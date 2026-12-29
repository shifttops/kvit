# Kvit — Архитектура и модель данных

## Модель данных: 6 таблиц PostgreSQL + Redis 7

В PostgreSQL хранятся только доменные сущности (6 таблиц, `sessions` вынесены в Redis). Все 5 групповых таблиц защищены `ENABLE` + `FORCE ROW LEVEL SECURITY`, гранулярными политиками по ролям/авторству, триггерами неизменяемости ключевых колонок и least-privilege правами роли `kvit_app`.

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
- `users`: учётная запись (`id`, `email` unique + регистронезависимый индекс `uq_users_email_lower`, `name`, `password_hash` `scrypt32k`, `created_at`). `kvit_app` имеет только `SELECT, INSERT`.
- `groups` *(FORCE RLS + trigger immutability)*: поездка/компания (`id`, `name`, `description`, `owner_id`, `invite_token` 24-byte base64url unique, `created_at`). `kvit_app` имеет `SELECT, INSERT, UPDATE` (без `DELETE`).
- `group_members` *(FORCE RLS)*: членство и роль (`group_id`, `user_id`, `role: owner | member`, `joined_at`, unique `(group_id, user_id)`, индекс `idx_group_members_user_id`). `kvit_app` имеет только `SELECT, INSERT`.
- `expenses` *(FORCE RLS + trigger immutability)*: расход (`id`, `group_id`, `title`, `category`, `amount_kopecks > 0`, `paid_by_user_id`, `split_mode: equal | manual`, `created_by_user_id`, `expense_date`, `created_at`, составной индекс `idx_expenses_group_created_id` по `(group_id, created_at DESC, id DESC)`). `kvit_app` имеет `SELECT, INSERT, UPDATE, DELETE`.
- `expense_shares` *(FORCE RLS + trigger immutability)*: доли участников (`expense_id`, `user_id`, `amount_kopecks >= 0`, unique `(expense_id, user_id)`). `kvit_app` имеет `SELECT, INSERT, DELETE` (без `UPDATE`).
- `settlements` *(FORCE RLS)*: фиксация возврата долга (`group_id`, `from_user_id`, `to_user_id`, `amount_kopecks > 0`, `note`, `recorded_by_user_id`, `created_at`, `from_user_id <> to_user_id`, составной индекс `idx_settlements_group_created_id` по `(group_id, created_at DESC, id DESC)`). `kvit_app` имеет `SELECT, INSERT, DELETE` (без `UPDATE`).

### Redis 7 (`redis:7-alpine`, ephemeral `volatile-lru`)
- **Аутентификация в production:** в [`compose.prod.yaml`](../../compose.prod.yaml) Redis запускается с `--requirepass "$REDIS_PASSWORD"`, а API подключается через `REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379`.
- **Сессии (`kvit:sess:<sha256(token)>`):** O(1) lookup JSON `{ id, email, name }` с нативным TTL (`SESSION_TTL_DAYS`, по умолчанию 14 дней). Отзыв старой сессии при повторном входе/регистрации предотвращает session fixation; нестроковые cookie-значения (например `j:{...}` от `cookie-parser`) безопасно игнорируются.
- **Распределённый rate limiter (`kvit:rl:<throttler>:<key>`):** [`RedisThrottlerStorage`](../../apps/api/src/redis/redis-throttler.storage.ts) выполняет атомарный Lua-скрипт (`INCR` + `PTTL` + `PEXPIRE` + `blockDuration`), общий для всех реплик API.
- **Real-time SSE Pub/Sub (`kvit:evt:group:<id>`, `kvit:evt:user:<id>`):** [`GroupEventsService`](../../apps/api/src/groups/group-events.service.ts) использует выделенное subscriber-подключение (`createSubscriber()`) с ref-counted подписками, публикует zero-PII сигналы инвалидации строго **после коммита** транзакции, перепроверяет сессию на каждом 20-секундном heartbeat и работает за Nginx с `proxy_buffering off`.
- **Healthcheck:** `GET /api/v1/health` помечен `@SkipThrottle()` и с таймаутом 3 с проверяет одновременно Postgres (`SELECT 1`) и Redis (`PING`), возвращая `503` при деградации любого из них.

## 8 одноответственных миграций

Схема управляется исключительно миграциями TypeORM (`synchronize: false`, правило **1 таблица = 1 миграция** + 2 миграции безопасности RLS):

1. [`1735460001000-CreateUsersTable.ts`](../../apps/api/src/database/migrations/1735460001000-CreateUsersTable.ts) — `pgcrypto` + таблица `users`.
2. [`1735460002000-CreateGroupsTable.ts`](../../apps/api/src/database/migrations/1735460002000-CreateGroupsTable.ts) — таблица `groups`.
3. [`1735460003000-CreateGroupMembersTable.ts`](../../apps/api/src/database/migrations/1735460003000-CreateGroupMembersTable.ts) — таблица `group_members` + индекс по `user_id`.
4. [`1735460004000-CreateExpensesTable.ts`](../../apps/api/src/database/migrations/1735460004000-CreateExpensesTable.ts) — таблица `expenses` + индекс `idx_expenses_group_created_id`.
5. [`1735460005000-CreateExpenseSharesTable.ts`](../../apps/api/src/database/migrations/1735460005000-CreateExpenseSharesTable.ts) — таблица `expense_shares`.
6. [`1735460006000-CreateSettlementsTable.ts`](../../apps/api/src/database/migrations/1735460006000-CreateSettlementsTable.ts) — таблица `settlements` + индекс `idx_settlements_group_created_id`.
7. [`1735460007000-EnableGroupRls.ts`](../../apps/api/src/database/migrations/1735460007000-EnableGroupRls.ts) — роль `kvit_app` (`NOSUPERUSER NOBYPASSRLS`), базовые `SECURITY DEFINER`-функции, `ENABLE` + `FORCE ROW LEVEL SECURITY` и стартовые политики на 5 групповых таблицах.
8. [`1735460008000-HardenRlsAndPrivileges.ts`](../../apps/api/src/database/migrations/1735460008000-HardenRlsAndPrivileges.ts) — усиление RLS и привилегий:
   - безопасная `kvit_current_user_id()` с regex-валидацией UUID (возвращает `NULL` вместо `22P02` на некорректном значении);
   - 3-колоночная `kvit_preview_invite(text)` (без `group_id`) и 1-аргументная `kvit_join_by_invite(text)`, берущая `user_id` исключительно из `kvit_current_user_id()`;
   - гранулярные `SELECT`/`INSERT`/`UPDATE`/`DELETE`-политики (`groups`, `expenses`, `expense_shares`, `settlements`) с проверкой владельца/автора и членства всех упомянутых пользователей (`kvit_user_in_group`);
   - `BEFORE UPDATE`-триггеры неизменяемости (`trg_groups_immutable_columns`, `trg_expenses_immutable_columns`, `trg_expense_shares_immutable_columns`, SQLSTATE `42501`);
   - least-privilege права `kvit_app` по таблицам и уникальный индекс `uq_users_email_lower`.

Подробное обоснование разделения ролей и RLS — в [`docs/knowledge/002-rls-and-redis-sessions.md`](../knowledge/002-rls-and-redis-sessions.md).

## Модульные сервисы `apps/api` и FSD-слои `apps/web`

### Backend (`apps/api`)
- `GroupsService`: `listGroupsForUser` (единый SQL CTE с `SUM`/`COUNT` в PostgreSQL без загрузки истории в Node), `createGroup`, `getGroupDetail` (возвращает участников без `email`), `updateGroup` (поддержка очистки `description: null`), `rotateInviteToken`.
- `ExpensesService`: `addExpense`, `updateExpense` (транзакция + `pessimistic_write` / `SELECT ... FOR UPDATE` для безопасной перезаписи долей при конкурентных запросах), `deleteExpense`.
- `SettlementsService`: `addSettlement`, `deleteSettlement`.
- `InvitesService`: `previewInvite` (вызывает `public.kvit_preview_invite`, отдаёт только `{ name, description, memberCount }`) и `joinByInvite` (вызывает 1-аргументную `public.kvit_join_by_invite($1)` внутри `RlsContextService.runAsUser`).
- `RlsContextService` & `RlsStartupCheckService`: задают транзакционно-локальный `app.current_user_id` через `set_config(..., true)` и при старте приложения проверяют роль `kvit_app`, отсутствие владения таблицами/привилегированных встроенных ролей, `FORCE RLS` и отсутствие тавтологичных политик (fail-closed).

### Frontend (`apps/web`, Feature-Sliced Design)
- **Формы на React Hook Form + Zod:** `LoginForm`, `RegisterForm`, `CreateGroupDialog`, `AddExpenseDialog`, `RecordSettlementDialog`, `GroupSettingsDialog` валидируют пользовательский ввод на клиенте через Zod-схемы и переводят суммы в целые копейки до отправки в API.
- **Auth Gates (`widgets/auth-gate/`):** `RequireAuthGate` защищает приватные экраны (`/groups`, `/groups/[groupId]`) с редиректом на `/login` (валидация относительного `next` через `safe-redirect.ts`), а `GuestOnlyGate` перенаправляет уже авторизованных пользователей со страниц `/login` и `/register`.

## Путь одного расхода от формы до нового баланса

1. **Форма (`AddExpenseDialog`)** принимает сумму в рублях, валидирует поля через React Hook Form + Zod и конвертирует рубли в целые копейки (`parseRubToKopecks`), отправляя `POST /api/v1/groups/:groupId/expenses` с cookie `kvit_sid`.
2. **Traefik + Nginx** терминируют TLS (HSTS), проксируют `/api/*` на NestJS внутри docker-сети (same-origin для `SameSite=Lax` cookie) и выставляют security headers (`Cache-Control: no-store` для `/api/`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `server_tokens off`).
3. **NestJS Middleware, Guards & ValidationPipe**:
   - CSRF-middleware проверяет `Origin` / `Sec-Fetch-Site: same-origin` на мутирующих cookie-запросах, блокирует неизвестный `Origin` и `Sec-Fetch-Site: cross-site`/`same-site` (`403`), а также любой `Content-Type` кроме `application/json` (`415`).
   - `ThrottlerGuard` (`RedisThrottlerStorage`) проверяет распределённый лимит в Redis через Lua-скрипт.
   - `AuthGuard` безопасно читает строковый `kvit_sid` (`readSessionCookie`), хэширует его (SHA-256) и получает пользователя из Redis (`kvit:sess:<sha256>`) за `O(1)`.
   - `GroupMemberGuard` проверяет членство в `:groupId` внутри `RlsContextService.runAsUser` (иначе `403`).
   - `ValidationPipe` валидирует DTO (`whitelist`, `forbidNonWhitelisted`, целые копейки `> 0`).
4. **Сервис (`ExpensesService.addExpense`)**:
   - Открывает транзакцию через `RlsContextService.runAsUser(userId)` (`SET LOCAL app.current_user_id`) под least-privilege ролью `kvit_app` с активным `FORCE RLS`.
   - Проверяет (и дублирует на уровне БД через RLS `WITH CHECK`), что `paidByUserId` и все участники деления реально состоят в группе (`400` на уровне API / `42501` на уровне БД).
   - Вызывает чистый доменный модуль `splitEqual` (детерминированный остаток `total % N`) или `validateManualSplit` (`sum(shares) === amountKopecks`).
   - Атомарно записывает строку в `expenses` и доли в `expense_shares`.
5. **Пересчёт и отображение**:
   - TanStack Query инвалидирует кэш (`['groups', groupId]` и `['groups']`).
   - `GET /api/v1/groups/:groupId` запускает `calculateGroupSummary` (итог, категории, балансы `paid - share + settledOut - settledIn`, упрощённые переводы `simplifyDebts`), а `GET /api/v1/groups` отдаёт свежие агрегаты из SQL CTE. Полный контракт API — в [`docs/api/contract.md`](../api/contract.md).
