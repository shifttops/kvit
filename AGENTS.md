# Kvit — Workspace Rules

Kvit (`kvit.cupworks.dev`) is a shared expense and trip settlement web app built as a `pnpm` monorepo with two isolated apps:

| Path | Stack | Local dev port | Role |
|---|---|---|---|
| `apps/api` | NestJS 11, TypeORM, PostgreSQL 16, Redis 7 | `3140` | Domain logic, auth, Redis sessions/throttling, Postgres RLS, ledger, migrations |
| `apps/web` | Next.js 15 (App Router), Tailwind CSS 4, shadcn/ui, FSD | `3040` | Responsive UI (mobile + desktop), talks to API via `/api/v1/*` |

Local infrastructure (`docker compose up -d postgres redis`):
- PostgreSQL 16 on `127.0.0.1:5440` (db `kvit`; migration owner role `kvit`, runtime app role `kvit_app`).
- Redis 7 on `127.0.0.1:6394` (`REDIS_URL=redis://127.0.0.1:6394`, TTL sessions + Lua rate limiting).

## Non-Negotiable Domain & Security Invariants

1. **Money is always integer kopecks (`amountKopecks: number` / Postgres `INTEGER`).** Never use floating-point types (`float`, `real`, `double precision`, JS decimals) in storage or arithmetic. Format RUB (`₽`) strictly at the UI boundary.
2. **Zero-sum balance invariant.** For every group at any time:
   - `sum(share.amountKopecks) === expense.amountKopecks` for every expense.
   - `sum(member.netBalanceKopecks) === 0` across all group members.
   - Equal split remainder is allocated deterministically (+1 kopeck to the first `total % N` participants sorted by `userId`).
3. **Settlements never alter total group spend.** Recording a debt settlement updates member balances and suggested transfers and appends to operation history, while `totalExpensesKopecks` sums expenses only.
4. **Defense-in-depth group isolation (anti-IDOR + PostgreSQL `FORCE RLS`).**
   - Every `/api/v1/groups/:groupId*` route enforces membership via `GroupMemberGuard` and executes DB queries inside `RlsContextService.runAsUser` (`SET LOCAL app.current_user_id`).
   - All 5 group-scoped tables (`groups`, `group_members`, `expenses`, `expense_shares`, `settlements`) enforce `ENABLE` + `FORCE ROW LEVEL SECURITY`. Runtime API connects as `kvit_app` (`NOSUPERUSER NOBYPASSRLS`); `RlsStartupCheckService` fails closed on boot if role or `FORCE RLS` is misconfigured.
   - Payer, all split participants, and settlement sides must belong to `:groupId`. `PATCH /expenses/:id` acquires a `FOR UPDATE` (`pessimistic_write`) row lock.
   - Privacy: `GroupDetailDto.members` never includes `email`. Invite preview/join use `SECURITY DEFINER` functions (`kvit_preview_invite`, `kvit_join_by_invite`); preview exposes only `groupId`, `name`, `description`, `memberCount`.
5. **Auth, Redis & perimeter safety.**
   - Passwords hashed with Node `crypto.scrypt` (`N=32768`) + random salt + `timingSafeEqual` (dummy check on unknown email).
   - Sessions (32-byte tokens) stored as SHA-256 keys (`kvit:sess:<sha256>`) in Redis 7 with native TTL and delivered via `HttpOnly; SameSite=Lax` cookie (`Secure` in production); re-login/register revokes the previous session cookie (anti-session-fixation).
   - Distributed rate limiting uses `RedisThrottlerStorage` (atomic Lua script on `kvit:rl:*`).
   - Mutating requests (`POST`/`PATCH`/`PUT`/`DELETE`) enforce `Origin`, `Sec-Fetch-Site: cross-site` (`403`), and reject HTML form `Content-Type` (`415`).
6. **Contracts & schema discipline.** Authoritative REST contract lives in `docs/api/contract.md`. Schema changes go through single-responsibility TypeORM migrations (1 table = 1 migration, `synchronize: false` always), executed under owner role `MIGRATION_DATABASE_URL` (`kvit`).

## Skills & Hooks

- `.agents/skills/verify-math-invariants/` — run before claiming ledger/calculation work done.
- `.agents/skills/security-check/` — run before merging auth, RLS, Redis, membership, invite, or Docker/Nginx changes.
- `.agents/skills/verify-visually/` — run the app, inspect desktop (1440px) and mobile (375px) screenshots.
- `.agents/skills/commit-and-stop/` — local commits only; never push without explicit user instruction.
- `.agents/hooks/` — PreToolUse guards blocking `.env` secret leaks, floating-point money columns, and destructive git operations.

## Where Truth Lives

1. `AGENTS.md` (this file) — workspace invariants & ports.
2. `apps/api/AGENTS.md` & `apps/web/AGENTS.md` — stack-specific rules (NestJS / Next.js FSD + shadcn MCP).
3. `docs/api/contract.md` — REST API contract.
4. `docs/architecture/overview.md` — entities, migrations, RLS/Redis architecture, request lifecycle.
5. `docs/knowledge/` — versioned engineering decisions (`001-money-in-kopecks.md`, `002-rls-and-redis-sessions.md`).

## Commands

```bash
pnpm --filter @kvit/api typecheck && pnpm --filter @kvit/api lint && pnpm --filter @kvit/api test && pnpm --filter @kvit/api test:e2e && pnpm --filter @kvit/api build
pnpm --filter @kvit/web typecheck && pnpm --filter @kvit/web lint && pnpm --filter @kvit/web build
```
