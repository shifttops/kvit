# Kvit — Архитектура и модель данных

## Сущности и связи

```mermaid
erDiagram
  users ||--o{ sessions : has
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

- `users`: учётная запись (`id`, `email` unique, `name`, `password_hash`).
- `sessions`: серверные отзываемые сессии (`token_hash` SHA-256 PK, `user_id`, `expires_at`).
- `groups`: поездка/компания (`id`, `name`, `description`, `owner_id`, `invite_token` 24-byte base64url unique).
- `group_members`: членство и роль (`group_id`, `user_id`, `role: owner | member`, unique `(group_id, user_id)`).
- `expenses`: расход (`id`, `group_id`, `title`, `category`, `amount_kopecks > 0`, `paid_by_user_id`, `split_mode: equal | manual`, `created_by_user_id`, `expense_date`).
- `expense_shares`: доли участников по расходу (`expense_id`, `user_id`, `amount_kopecks >= 0`).
- `settlements`: фиксация возврата долга (`group_id`, `from_user_id`, `to_user_id`, `amount_kopecks > 0`, `note`, `recorded_by_user_id`, `from_user_id <> to_user_id`).

## Путь одного расхода от формы до нового баланса

1. **Форма (`AddExpenseDialog`)** принимает сумму в рублях, проверяет корректность и конвертирует рубли в целые копейки (`parseRubToKopecks`), отправляя `POST /api/v1/groups/:groupId/expenses` с cookie `kvit_sid`.
2. **Nginx** проксирует `/api/*` на NestJS внутри docker-сети (один origin с фронтом, без CORS-проблем для `SameSite=Lax` cookie).
3. **NestJS Guards & ValidationPipe**:
   - `AuthGuard` хэширует `kvit_sid` (SHA-256) и проверяет активную сессию в `sessions`.
   - `GroupMemberGuard` проверяет, что текущий пользователь состоит в `:groupId` (иначе `403`).
   - `ValidationPipe` валидирует DTO (`whitelist`, `forbidNonWhitelisted`, целые копейки `> 0`).
4. **Сервис (`GroupsService.addExpense`)**:
   - Проверяет, что `paidByUserId` и все участники деления реально состоят в группе (`400` при попытке подмены).
   - Вызывает чистый доменный модуль `splitEqual` (детерминированное распределение остатка `total % N`) или `validateManualSplit` (`sum(shares) === amountKopecks`).
   - В одной транзакции PostgreSQL сохраняет запись в `expenses` и строки в `expense_shares`.
5. **Пересчёт и отображение**:
   - TanStack Query инвалидирует кэш группы (`['groups', groupId]` и `['groups']`).
   - `GET /api/v1/groups/:groupId` запускает `calculateGroupSummary`: пересчитывает `totalExpensesKopecks`, разбивку по категориям, детальные балансы участников (`paid - share + settledOut - settledIn`) и упрощённый список переводов (`simplifyDebts`).
