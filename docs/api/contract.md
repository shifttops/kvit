# Kvit — REST API Contract (`/api/v1`)

Authoritative backend-to-frontend contract. All monetary amounts are **integer kopecks** (`amountKopecks`, `100 = 1 ₽`, max `1_000_000_000`). Dates are ISO-8601 UTC strings (`expenseDate` is `YYYY-MM-DD`).

## Security, Sessions & Perimeter Guarantees
- **Session cookie:** `kvit_sid` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true` or `NODE_ENV=production`). Non-string cookie values (such as `cookie-parser` `j:{...}` JSON objects) are safely ignored (`401` on protected routes, `204` on logout).
- **Session store:** Redis 7 (`--requirepass` in production) under key `kvit:sess:<sha256(token)>` with native TTL (`SESSION_TTL_DAYS`, default 14 days). Re-authenticating via `register`, `login`, or `demo` revokes any previous `kvit_sid` session (anti-session-fixation).
- **Caching:** Nginx sets `Cache-Control: no-store` on all `/api/*` responses.
- **Rate limiting:** Distributed via `RedisThrottlerStorage` (atomic Lua script on `kvit:rl:*`): global default `120 req/min`; stricter limits on `auth/register` (`15/min`), `auth/login` (`20/min`), `auth/demo` (`30/min`), `groups/:groupId/invite/rotate` (`10/min`), `invites/:token` (`30/min`), `invites/:token/join` (`20/min`). `GET /api/v1/health` is decorated with `@SkipThrottle()` so health probes never trigger or consume rate-limit buckets.
- **CSRF & Content-Type guard (mutating `POST`/`PATCH`/`PUT`/`DELETE`):**
  - Unknown `Origin` (not in `APP_ORIGIN`) → `403`.
  - `Sec-Fetch-Site: cross-site` or `Sec-Fetch-Site: same-site` → `403`.
  - Cookie-authenticated mutating requests (carrying `kvit_sid`) MUST send either an allowed `Origin` or `Sec-Fetch-Site: same-origin` (missing both → `403`).
  - Any `Content-Type` other than `application/json` (or a non-empty body without `Content-Type`) → `415`.
- **Database isolation:** All group-scoped endpoints run under least-privilege PostgreSQL role `kvit_app` (`NOSUPERUSER NOBYPASSRLS`) with `ENABLE` + `FORCE ROW LEVEL SECURITY`, owner/author/membership policies, `BEFORE UPDATE` immutability triggers, and transaction-local `app.current_user_id`.

## Health
- `GET /api/v1/health` *(Public, `@SkipThrottle()`, 3s probe timeout)*
  - `200 { status: "ok", db: "ok", redis: "ok" }`
  - `503 { status: "degraded", db: "ok" | "error", redis: "ok" | "error" }`

## Auth & Session
- `POST /api/v1/auth/register`
  - Body: `{ name: string (2..60), email: string, password: string (8..128) }`
  - `201 { user: UserDto }` + `Set-Cookie: kvit_sid=...` (revokes previous session if present)
  - `409` if email already registered (case-insensitive unique index `uq_users_email_lower`)
- `POST /api/v1/auth/login`
  - Body: `{ email: string, password: string }`
  - `200 { user: UserDto }` + `Set-Cookie: kvit_sid=...` (revokes previous session if present)
  - `401` generic `"Неверный email или пароль"`
- `POST /api/v1/auth/demo` (defaults to **disabled** in production unless `ENABLE_DEMO_LOGIN=true`; enabled by default outside production unless `ENABLE_DEMO_LOGIN=false`)
  - Body: `{ persona?: "sasha" | "petya" | "dima" }` (defaults to `"sasha"`)
  - `200 { user: UserDto }` + `Set-Cookie: kvit_sid=...` | `403` when demo login disabled
- `POST /api/v1/auth/logout` → `204` (deletes `kvit:sess:<sha256>` in Redis & clears cookie)
- `GET /api/v1/auth/me` (Auth required) → `200 { user: UserDto }` | `401`
  - `UserDto`: `{ id: string, email: string, name: string }`

## Groups (Auth Required)
- `GET /api/v1/groups` → `200 { groups: GroupListItemDto[] }`
  - Computed via single SQL CTE (`SUM`/`COUNT`) in PostgreSQL without loading expense history into Node memory.
  - `GroupListItemDto`: `{ id, name, description, role, memberCount, totalExpensesKopecks, myBalanceKopecks, createdAt }`
- `POST /api/v1/groups`
  - Body: `{ name: string (2..80), description?: string (0..240) }`
  - `201 { group: GroupListItemDto }`
- `GET /api/v1/groups/:groupId` (Requires `GroupMemberGuard`)
  - `200 GroupDetailDto`:
    - `group`: `{ id, name, description, ownerId, myRole, inviteToken, createdAt }`
    - `members`: `{ userId, name, role, joinedAt }[]` *(never includes `email`)*
    - `summary`: `{ totalExpensesKopecks, expensesCount, settlementsCount }`
    - `categoryBreakdown`: `{ category, label, totalKopecks, count, sharePercent }[]`
    - `balances`: `{ userId, name, paidKopecks, shareKopecks, settledOutKopecks, settledInKopecks, netBalanceKopecks }[]`
    - `transfers`: `{ fromUserId, fromUserName, toUserId, toUserName, amountKopecks }[]`
    - `operations`: `OperationDto[]` (chronological desc union of `type: 'expense'` and `type: 'settlement'`)
- `PATCH /api/v1/groups/:groupId` (Requires `GroupMemberGuard`, Owner only)
  - Body: `{ name?: string (2..80), description?: string | null (0..240) }`
  - `description: null` (or whitespace-only string) clears `description` to `null`; `name: null` is rejected with `400`.
  - `200 { group: { id, name, description } }` | `400` | `403`
- `POST /api/v1/groups/:groupId/invite/rotate` (Requires `GroupMemberGuard`, Owner only)
  - `200 { inviteToken: string }` | `403`

## Invites
Backed by PostgreSQL `SECURITY DEFINER` functions (`public.kvit_preview_invite(text)`, `public.kvit_join_by_invite(text)`) so outsiders cannot query `groups` directly under RLS, and join always binds to the session-local `app.current_user_id`.

- `GET /api/v1/invites/:token` (Public — returns `{ name, description, memberCount, alreadyMember }` for guests & non-members with NO `groupId`/member/expense leakage; when an authenticated session already belongs to the group, returns `alreadyMember: true` and `groupId`)
  - `200 { name, description, memberCount, alreadyMember, groupId? }` | `404`
- `POST /api/v1/invites/:token/join` (Auth required, idempotent)
  - `200 { groupId, joined: boolean }` | `404`

## Expenses (Auth + `GroupMemberGuard`)
Categories: `food | transport | tickets | lodging | entertainment | other`.

- `POST /api/v1/groups/:groupId/expenses`
  - Body (`splitMode: "equal"`):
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
  - Server and DB RLS policies enforce: `paidByUserId` and all participants belong to `:groupId`; `amountKopecks > 0`; manual `sum(shares) === amountKopecks`.
  - `201 { id: string }`
- `PATCH /api/v1/groups/:groupId/expenses/:expenseId` (Expense author or group owner only)
  - Body: same payload as `POST` (`CreateExpenseDto`).
  - Acquires `FOR UPDATE` (`pessimistic_write`) row lock on the expense before replacing shares atomically.
  - `200 { id: string }` | `403` | `404`
- `DELETE /api/v1/groups/:groupId/expenses/:expenseId` (Expense author or group owner only) → `204`

## Settlements (Auth + `GroupMemberGuard`)
- `POST /api/v1/groups/:groupId/settlements`
  - Body: `{ fromUserId: string, toUserId: string, amountKopecks: number (>0), note?: string (0..200) }`
  - Server and DB RLS policies enforce: both users belong to `:groupId`, `fromUserId !== toUserId`, `amountKopecks > 0`.
  - `201 { id: string }`
- `DELETE /api/v1/groups/:groupId/settlements/:settlementId` (Recorder or group owner only) → `204`

## Real-Time Updates (SSE over Redis Pub/Sub)
- `GET /api/v1/groups/events` *(Auth required, `@SkipThrottle()`, `text/event-stream`)*
  - Emits `event: connected` immediately (`{"scope":"user"}`), then `event: groups_updated` with zero-PII invalidation payload `{"type","groupId","ts"}` whenever any group the user belongs to changes.
- `GET /api/v1/groups/:groupId/events` *(Auth + `GroupMemberGuard`, `@SkipThrottle()`, `text/event-stream`)*
  - Emits `event: connected` immediately (`{"scope":"group","groupId":"..."}`), then `event: group_updated` with `{"type","groupId","ts"}` on `group.updated`, `invite.rotated`, `member.joined`, `expense.created|updated|deleted`, and `settlement.created|deleted`.
- Security & streaming guarantees:
  - Events are published strictly **after** PostgreSQL transaction commit via Redis Pub/Sub (`kvit:evt:group:<id>` and `kvit:evt:user:<id>`).
  - Payloads contain zero PII or financial data; clients refetch through RLS-protected REST endpoints.
  - Per-user concurrent stream cap (`12`, evicting oldest), 20s `: keep-alive` heartbeat with live Redis session re-verification (revoked/expired sessions close automatically), and Nginx `proxy_buffering off` + `Cache-Control: no-store, no-transform`.
