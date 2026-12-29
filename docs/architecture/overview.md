# Kvit — Архитектура и модель данных

## Модель данных: 6 таблиц PostgreSQL + Redis 7

В PostgreSQL хранятся только доменные сущности (6 таблиц, `sessions` вынесены в Redis). Все 5 групповых таблиц защищены `ENABLE` + `FORCE ROW LEVEL SECURITY`.

```mermaid
erDiagram
  users ||--o{ groups : owns
  groups ||--o{ group_members : contains
  users ||--o{ group_members : joins
  groups ||--o{ expenses : tracks
  expenses ||--o{ expense_shares : split_into
  users ||--o{ expenses : pays
  users ||--o{ expense_shares : owes
  groups ||--o{ settlements : records
  users ||--o{ settlements : sends_or_receives
```

### PostgreSQL 16 (6 таблиц)
- `users`: учётная запись (`id`, `email` unique, `name`, `password_hash` `scrypt32k`, `created_at`).
- `groups` *(FORCE RLS)*: поездка/компания (`id`, `name`, `description`, `owner_id`, `invite_token` 24-byte base64url unique, `created_at`).
- `group_members` *(FORCE RLS)*: членство и роль (`group_id`, `user_id`, `role: owner | member`, `joined_at`, unique `(group_id, user_id)`, индекс `idx_group_members_user_id`).
- `expenses` *(FORCE RLS)*: расход (`id`, `group_id`, `title`, `category`, `amount_kopecks > 0`, `paid_by_user_id`, `split_mode: equal | manual`, `created_by_user_id`, `expense_date`, `created_at`, составной индекс `idx_expenses_group_created_id` по `(group_id, created_at DESC, id DESC)`).
- `expense_shares` *(FORCE RLS)*: доли участников (`expense_id`, `user_id`, `amount_kopecks >= 0`, unique `(expense_id, user_id)`).
- `settlements` *(FORCE RLS)*: фиксация возврата долга (`group_id`, `from_user_id`, `to_user_id`, `amount_kopecks > 0`, `note`, `recorded_by_user_id`, `created_at`, `from_user_id <> to_user_id`, составной индекс `idx_settlements_group_created_id` по `(group_id, created_at DESC, id DESC)`).

### Redis 7 (`redis:7-alpine`, ephemeral `volatile-lru`)
- **Сессии (`kvit:sess:<sha256(token)>`):** O(1) lookup JSON `{ id, email, name }` с нативным TTL (`SESSION_TTL_DAYS`, по умолчанию 14 дней). Отзыв старой сессии при повторном входе/регистрации предотвращает session fixation.
- **Распределённый rate limiter (`kvit:rl:<throttler>:<key>`):** [`RedisThrottlerStorage`](../../apps/api/src/redis/redis-throttler.storage.ts) выполняет атомарный Lua-скрипт (`INCR` + `PTTL` + `PEXPIRE` + `blockDuration`), общий для всех реплик API.
- **Healthcheck:** `GET /api/v1/health` проверяет одновременно Postgres (`SELECT 1`) и Redis (`PING`), возвращая `503` при деградации любого из них.

## 7 одноответственных миграций

Схема управляется исключительно миграциями TypeORM (`synchronize: false`, правило **1 таблица = 1 миграция**):

1. [`1735460001000-CreateUsersTable.ts`](../../apps/api/src/database/migrations/1735460001000-CreateUsersTable.ts) — `pgcrypto` + таблица `users`.
2. [`1735460002000-CreateGroupsTable.ts`](../../apps/api/src/database/migrations/1735460002000-CreateGroupsTable.ts) — таблица `groups`.
3. [`1735460003000-CreateGroupMembersTable.ts`](../../apps/api/src/database/migrations/1735460003000-CreateGroupMembersTable.ts) — таблица `group_members` + индекс по `user_id`.
4. [`1735460004000-CreateExpensesTable.ts`](../../apps/api/src/database/migrations/1735460004000-CreateExpensesTable.ts) — таблица `expenses` + индекс `idx_expenses_group_created_id`.
5. [`1735460005000-CreateExpenseSharesTable.ts`](../../apps/api/src/database/migrations/1735460005000-CreateExpenseSharesTable.ts) — таблица `expense_shares`.
6. [`1735460006000-CreateSettlementsTable.ts`](../../apps/api/src/database/migrations/1735460006000-CreateSettlementsTable.ts) — таблица `settlements` + индекс `idx_settlements_group_created_id`.
7. [`1735460007000-EnableGroupRls.ts`](../../apps/api/src/database/migrations/1735460007000-EnableGroupRls.ts) — роль `kvit_app` (`NOSUPERUSER NOBYPASSRLS`), `SECURITY DEFINER`-функции (`kvit_current_user_id`, `kvit_is_group_member`, `kvit_is_group_owner`, `kvit_preview_invite`, `kvit_join_by_invite`), `ENABLE` + `FORCE ROW LEVEL SECURITY` и политики на 5 групповых таблицах.

Подробное обоснование разделения ролей и RLS — в [`docs/knowledge/002-rls-and-redis-sessions.md`](../knowledge/002-rls-and-redis-sessions.md).

## Модульные сервисы `apps/api`

- `GroupsService`: `listGroupsForUser` (единый SQL CTE с `SUM`/`COUNT` в PostgreSQL без загрузки истории в Node), `createGroup`, `getGroupDetail` (возвращает участников без `email`), `updateGroup`, `rotateInviteToken`.
- `ExpensesService`: `addExpense`, `updateExpense` (транзакция + `pessimistic_write` / `SELECT ... FOR UPDATE` для безопасной перезаписи долей при конкурентных запросах), `deleteExpense`.
- `SettlementsService`: `addSettlement`, `deleteSettlement`.
- `InvitesService`: `previewInvite` (вызывает `public.kvit_preview_invite`) и `joinByInvite` (вызывает `public.kvit_join_by_invite`).
- `RlsContextService` & `RlsStartupCheckService`: задают транзакционно-локальный `app.current_user_id` через `set_config(..., true)` и при старте приложения проверяют роль `kvit_app` и `FORCE RLS` (fail-closed).

## Путь одного расхода от формы до нового баланса

1. **Форма (`AddExpenseDialog`)** принимает сумму в рублях, валидирует поля (Zod) и конвертирует рубли в целые копейки (`parseRubToKopecks`), отправляя `POST /api/v1/groups/:groupId/expenses` с cookie `kvit_sid`.
2. **Traefik + Nginx** терминируют TLS (HSTS), проксируют `/api/*` на NestJS внутри docker-сети (same-origin для `SameSite=Lax` cookie) и выставляют security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `server_tokens off`).
3. **NestJS Middleware, Guards & ValidationPipe**:
   - CSRF-middleware проверяет `Origin`, блокирует `Sec-Fetch-Site: cross-site` (`403`) и HTML-form `Content-Type` (`415`).
   - `ThrottlerGuard` (`RedisThrottlerStorage`) проверяет распределённый лимит в Redis через Lua-скрипт.
   - `AuthGuard` хэширует `kvit_sid` (SHA-256) и получает пользователя из Redis (`kvit:sess:<sha256>`) за `O(1)`.
   - `GroupMemberGuard` проверяет членство в `:groupId` внутри `RlsContextService.runAsUser` (иначе `403`).
   - `ValidationPipe` валидирует DTO (`whitelist`, `forbidNonWhitelisted`, целые копейки `> 0`).
4. **Сервис (`ExpensesService.addExpense`)**:
   - Открывает транзакцию через `RlsContextService.runAsUser(userId)` (`SET LOCAL app.current_user_id`) под ролью `kvit_app` с активным `FORCE RLS`.
   - Проверяет, что `paidByUserId` и все участники деления реально состоят в группе (`400` при попытке подмены).
   - Вызывает чистый доменный модуль `splitEqual` (детерминированный остаток `total % N`) или `validateManualSplit` (`sum(shares) === amountKopecks`).
   - Атомарно записывает строку в `expenses` и доли в `expense_shares`.
5. **Пересчёт и отображение**:
   - TanStack Query инвалидирует кэш (`['groups', groupId]` и `['groups']`).
   - `GET /api/v1/groups/:groupId` запускает `calculateGroupSummary` (итог, категории, балансы `paid - share + settledOut - settledIn`, упрощённые переводы `simplifyDebts`), а `GET /api/v1/groups` отдаёт свежие агрегаты из SQL CTE. Полный контракт API — в [`docs/api/contract.md`](../api/contract.md).
