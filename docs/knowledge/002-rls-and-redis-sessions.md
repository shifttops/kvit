---
name: rls-and-redis-sessions
description: Defense-in-depth PostgreSQL FORCE RLS with least-privilege runtime role, immutability triggers, and Redis 7 authenticated TTL sessions + atomic Lua rate limiting
type: project
updated: 2026-12-29
---

Kvit enforces group data isolation and write boundaries inside PostgreSQL itself (`ENABLE` + `FORCE ROW LEVEL SECURITY`, least-privilege table grants, and `BEFORE UPDATE` immutability triggers) on top of NestJS guards, and stores high-frequency auth sessions and distributed rate-limit counters in Redis 7 (`redis:7-alpine`, authenticated with `--requirepass` in production) rather than PostgreSQL.

## Why

1. **Application guards alone are single-layer.** A forgotten `WHERE group_id = ...`, missing role check, or guard omission on a future endpoint could leak or mutate another group's expenses. `FORCE ROW LEVEL SECURITY` with a least-privilege, non-superuser runtime role makes cross-group reads return `0` rows, blocks regular members from mutating owner/other-author records, and rejects forged cross-group or outsider-referencing writes with PostgreSQL SQLSTATE `42501` even on raw SQL.
2. **Postgres should not pay for every request's session read or rate-limit increment.** Moving sessions and throttling to Redis 7 removes the `sessions` table from Postgres, gives `O(1)` TTL session lookups, and keeps rate limiting consistent across multiple API replicas.

## PostgreSQL `ENABLE` + `FORCE ROW LEVEL SECURITY` & Privilege Hardening

- **Separated roles (`1735460007000-EnableGroupRls.ts` + `1735460008000-HardenRlsAndPrivileges.ts`):**
  - **Migration/owner role (`kvit`, `MIGRATION_DATABASE_URL`):** owns schema objects, runs all 8 migrations and optional idempotent demo seed at container boot (`apps/api/Dockerfile`), then `MIGRATION_DATABASE_URL` and `DB_APP_PASSWORD` are `unset` before `exec node dist/main.js`.
  - **Runtime role (`kvit_app`, `DATABASE_URL`):** `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN NOBYPASSRLS`, non-owner of all tables, with **least-privilege per-table grants** tightened in migration 8:
    - `users`: `SELECT, INSERT` (no `UPDATE`/`DELETE`; case-insensitive `uq_users_email_lower` index)
    - `groups`: `SELECT, INSERT, UPDATE` (no `DELETE`)
    - `group_members`: `SELECT, INSERT` (no `UPDATE`/`DELETE`)
    - `expenses`: `SELECT, INSERT, UPDATE, DELETE`
    - `expense_shares`: `SELECT, INSERT, DELETE` (no `UPDATE`)
    - `settlements`: `SELECT, INSERT, DELETE` (no `UPDATE`)
- **Protected tables (5):** `groups`, `group_members`, `expenses`, `expense_shares`, `settlements` all have both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` (`users` has no RLS so auth flows can look up credentials).
- **Fine-grained RLS policies (migration 8):**
  - `groups`: only `kvit_is_group_owner(id)` may `UPDATE` (with `owner_id = kvit_current_user_id()`) or `DELETE`.
  - `expenses` & `expense_shares`: `INSERT` requires `created_by_user_id = kvit_current_user_id()` and verifies payer/share users belong to the group via `public.kvit_user_in_group(...)`; `UPDATE`/`DELETE` restricted to group owner or expense creator.
  - `settlements`: `INSERT` requires `recorded_by_user_id = kvit_current_user_id()` and verifies both `from_user_id` and `to_user_id` belong to the group via `public.kvit_user_in_group(...)`; `DELETE` restricted to group owner or recorder.
- **Immutability triggers (`BEFORE UPDATE`, SQLSTATE `42501`, migration 8):**
  - `trg_groups_immutable_columns`: forbids modifying `id`, `owner_id`, `created_at`.
  - `trg_expenses_immutable_columns`: forbids modifying `id`, `group_id`, `created_by_user_id`, `created_at`.
  - `trg_expense_shares_immutable_columns`: forbids modifying `id`, `expense_id`.
- **Transaction-local user context ([`RlsContextService`](../../apps/api/src/database/rls-context.service.ts)):** `runAsUser(userId, fn)` opens a transaction and executes `SELECT set_config('app.current_user_id', $1, true)` (`SET LOCAL`), guaranteeing context never leaks across pooled connections. `public.kvit_current_user_id()` validates UUID format via regex and returns `NULL` cleanly on malformed values (no `22P02` cast crash).
- **Fail-closed startup verification ([`RlsStartupCheckService`](../../apps/api/src/database/rls-startup-check.service.ts)):** on `onModuleInit`, verifies `kvit_app` is not superuser/`BYPASSRLS`, is not a member of `pg_read_all_data`/`pg_write_all_data`/`pg_execute_server_program`, does not own (nor inherit from the owner of) any protected table, and that all 5 tables have `ENABLE` + `FORCE RLS` plus active non-tautology policies. When `NODE_ENV=production` or `ENFORCE_RLS_ROLE=true`, any violation aborts startup.
- **Controlled invite entrypoints (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO kvit_app`):**
  - `public.kvit_preview_invite(text)` — returns only 3 safe columns (`name`, `description`, `member_count`); omits `group_id`.
  - `public.kvit_join_by_invite(text)` — 1-argument function that reads `kvit_current_user_id()` internally (returns 0 rows if unset), preventing any caller from enrolling another user ID, and runs idempotent `INSERT ... ON CONFLICT DO NOTHING` returning `(group_id, joined)`.
- **Automated proof:** [`apps/api/test/rls-isolation.spec.ts`](../../apps/api/test/rls-isolation.spec.ts) connects as `kvit_app` and verifies role flags, `FORCE RLS`, `0` rows on unset/malformed/outsider `app.current_user_id`, regular-member write denial, `42501` immutability triggers, `42501` RLS `WITH CHECK` rejection of outsider/spoofed inserts, `42501` least-privilege grant enforcement, 3-column `kvit_preview_invite`, and 1-arg `kvit_join_by_invite`.

## Redis 7 Sessions & Distributed Throttling

- **Production authentication (`compose.prod.yaml`):** Redis runs with `--requirepass "$REDIS_PASSWORD"`, and `api` connects via `REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379`.
- **Sessions (`AuthService` / `AuthController`):** 32-byte random opaque cookie `kvit_sid` stored in Redis as `kvit:sess:<sha256(token)>` with JSON `{ id, email, name }` and `SETEX` TTL (`SESSION_TTL_DAYS`, default 14d). `readSessionCookie` ignores non-string values (such as `cookie-parser` `j:{...}` JSON cookies), and re-login, registration, and demo login revoke any previous `kvit_sid` key to block session fixation.
- **Rate limiting ([`RedisThrottlerStorage`](../../apps/api/src/redis/redis-throttler.storage.ts)):** stores counters at `kvit:rl:<throttlerName>:<key>` via an atomic Lua script (`INCR`, `PTTL`, `PEXPIRE`, block duration).
- **Healthcheck (`GET /api/v1/health`):** decorated with `@SkipThrottle()`, probes both Postgres (`SELECT 1`) and Redis (`PING`) with a 3s timeout, returning `503` if either dependency is degraded.

## Frontend Auth Gates & Form Validation

- Forms in `apps/web` (`LoginForm`, `RegisterForm`, `CreateGroupDialog`, `AddExpenseDialog`, `RecordSettlementDialog`, `GroupSettingsDialog`) use React Hook Form + Zod.
- `RequireAuthGate` and `GuestOnlyGate` (`apps/web/src/widgets/auth-gate/`) enforce client-side route gating with safe relative redirect checks (`safe-redirect.ts`).

## How to Apply

- Always wrap group-scoped queries in `RlsContextService.runAsUser(userId, ...)`.
- Never run the API server as `kvit` or a superuser, and never grant `BYPASSRLS` or table ownership to `kvit_app`.
- When adding a new group-scoped table, add a dedicated single-table migration plus `ENABLE` + `FORCE ROW LEVEL SECURITY` policies, least-privilege `kvit_app` grants, and immutability triggers where appropriate, and update `RLS_PROTECTED_TABLES` in `RlsStartupCheckService` and `apps/api/test/rls-isolation.spec.ts`.
