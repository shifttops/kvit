# Kvit — REST API Contract (`/api/v1`)

Authoritative backend-to-frontend contract. All monetary amounts are **integer kopecks** (`amountKopecks`, `100 = 1 ₽`). Dates are ISO-8601 UTC strings.

## Auth & Session
Session cookie: `kvit_sid` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true`).

- `GET /api/v1/health` → `200 { status: "ok", db: "ok" }`
- `POST /api/v1/auth/register`
  - Body: `{ name: string (2..60), email: string, password: string (8..128) }`
  - `201 { user: UserDto }` + `Set-Cookie: kvit_sid=...`
  - `409` if email already registered
- `POST /api/v1/auth/login`
  - Body: `{ email: string, password: string }`
  - `200 { user: UserDto }` + `Set-Cookie: kvit_sid=...`
  - `401` generic `"Неверный email или пароль"`
- `POST /api/v1/auth/logout` → `204` (deletes session row & clears cookie)
- `GET /api/v1/auth/me` → `200 { user: UserDto }` | `401`

## Groups & Invites (Auth Required unless noted)
- `GET /api/v1/groups` → `200 { groups: GroupListItemDto[] }`
  - `GroupListItemDto`: `{ id, name, description, role, memberCount, totalExpensesKopecks, myBalanceKopecks, createdAt }`
- `POST /api/v1/groups`
  - Body: `{ name: string (2..80), description?: string (0..240) }`
  - `201 { group: GroupListItemDto }`
- `GET /api/v1/groups/:groupId` (Requires `GroupMemberGuard`)
- `PATCH /api/v1/groups/:groupId` (Owner only) — `{ name?: string, description?: string }` → `200 { group }`
- `POST /api/v1/groups/:groupId/expenses` / `PATCH /api/v1/groups/:groupId/expenses/:expenseId` (Author or owner) / `DELETE`
  - `200 GroupDetailDto`:
    - `group`: `{ id, name, description, ownerId, myRole, inviteToken, createdAt }`
    - `members`: `{ userId, name, email, role, joinedAt }[]`
    - `summary`: `{ totalExpensesKopecks, expensesCount, settlementsCount }`
    - `categoryBreakdown`: `{ category, label, totalKopecks, count, sharePercent }[]`
    - `balances`: `{ userId, name, paidKopecks, shareKopecks, settledOutKopecks, settledInKopecks, netBalanceKopecks }[]`
    - `transfers`: `{ fromUserId, fromUserName, toUserId, toUserName, amountKopecks }[]`
    - `operations`: `OperationDto[]` (chronological desc union of `type: 'expense'` and `type: 'settlement'`)
- `POST /api/v1/groups/:groupId/invite/rotate` (Owner only) → `200 { inviteToken: string }`
- `GET /api/v1/invites/:token` (Public — zero expense or member data leaked)
  - `200 { groupId, name, description, memberCount }` | `404`
- `POST /api/v1/invites/:token/join` (Auth required, idempotent)
  - `200 { groupId, joined: boolean }` | `404`

## Expenses (Auth + `GroupMemberGuard`)
Categories: `food | transport | tickets | lodging | entertainment | other`.

- `POST /api/v1/groups/:groupId/expenses`
  - Body:
    ```json
    {
      "title": "Ужин",
      "category": "food",
      "amountKopecks": 600000,
      "paidByUserId": "uuid",
      "splitMode": "equal",
      "participantIds": ["uuid1", "uuid2"],
      "expenseDate": "2026-12-28"
    }
    ```
    Or for `splitMode: "manual"`:
    ```json
    {
      "title": "Такси",
      "category": "transport",
      "amountKopecks": 150000,
      "paidByUserId": "uuid",
      "splitMode": "manual",
      "shares": [
        { "userId": "uuid1", "amountKopecks": 50000 },
        { "userId": "uuid2", "amountKopecks": 100000 }
      ]
    }
    ```
  - Server enforces: `paidByUserId` and all participants belong to `:groupId`; `amountKopecks > 0`; manual `sum(shares) === amountKopecks`.
  - `201 { id: string }`
- `DELETE /api/v1/groups/:groupId/expenses/:expenseId` (Expense creator or group owner only) → `204`

## Settlements (Auth + `GroupMemberGuard`)
- `POST /api/v1/groups/:groupId/settlements`
  - Body: `{ fromUserId: string, toUserId: string, amountKopecks: number (>0), note?: string }`
  - Server enforces: both users belong to `:groupId`, `fromUserId !== toUserId`, `amountKopecks > 0`.
  - `201 { id: string }`
- `DELETE /api/v1/groups/:groupId/settlements/:settlementId` (Recorder or group owner only) → `204`
