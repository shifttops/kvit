---
name: rls-and-redis-sessions
description: Defense-in-depth PostgreSQL FORCE RLS with separated runtime role plus Redis 7 TTL sessions and atomic Lua rate limiting
type: project
updated: 2026-12-29
---

Kvit enforces group data isolation inside PostgreSQL itself (`ENABLE` + `FORCE ROW LEVEL SECURITY`) on top of NestJS guards, and stores high-frequency auth sessions and distributed rate-limit counters in Redis 7 (`redis:7-alpine`) rather than PostgreSQL.

## Why

1. **Application guards alone are single-layer.** A forgotten `WHERE group_id = ...` or guard omission on a future endpoint could leak another group's expenses. `FORCE ROW LEVEL SECURITY` with a non-superuser runtime role makes cross-group reads return `0` rows and cross-group writes fail with PostgreSQL SQLSTATE `42501` even on raw SQL.
2. **Postgres should not pay for every request's session read or rate-limit increment.** Moving sessions and throttling to Redis 7 removes the `sessions` table from Postgres, gives `O(1)` TTL session lookups, and keeps rate limiting consistent across multiple API replicas.

## PostgreSQL `ENABLE` + `FORCE ROW LEVEL SECURITY`

- **Separated roles (`1735460007000-EnableGroupRls.ts`):**
  - **Migration/owner role (`kvit`, `MIGRATION_DATABASE_URL`):** owns schema objects, runs the 7 single-responsibility migrations and idempotent demo seed at container boot (`apps/api/Dockerfile`), then `MIGRATION_DATABASE_URL` and `DB_APP_PASSWORD` are `unset` before `exec node dist/main.js`.
  - **Runtime role (`kvit_app`, `DATABASE_URL`):** `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN NOBYPASSRLS`, granted only `SELECT, INSERT, UPDATE, DELETE` on the 6 tables and `EXECUTE` on 5 helper functions.
- **Protected tables (5):** `groups`, `group_members`, `expenses`, `expense_shares`, `settlements` all have both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` (`users` has no RLS so auth flows can look up credentials).
- **Transaction-local user context ([`RlsContextService`](../../apps/api/src/database/rls-context.service.ts)):** `runAsUser(userId, fn)` opens a transaction and executes `SELECT set_config('app.current_user_id', $1, true)` (equivalent to `SET LOCAL`), guaranteeing context never leaks across pooled connections.
- **Fail-closed startup verification ([`RlsStartupCheckService`](../../apps/api/src/database/rls-startup-check.service.ts)):** on `onModuleInit`, queries `pg_roles` (`rolsuper`, `rolbypassrls`) and `pg_class` (`relrowsecurity`, `relforcerowsecurity`). When `NODE_ENV=production` or `ENFORCE_RLS_ROLE=true`, any violation aborts startup.
- **Controlled invite entrypoints:** outsiders cannot read `groups` directly. [`InvitesService`](../../apps/api/src/groups/invites.service.ts) calls `SECURITY DEFINER` functions pinned to `SET search_path = public, pg_temp` (`REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO kvit_app`):
  - `public.kvit_preview_invite(text)` — returns only 4 safe columns (`group_id`, `name`, `description`, `member_count`).
  - `public.kvit_join_by_invite(text, uuid)` — idempotent `INSERT ... ON CONFLICT DO NOTHING` returning `(group_id, joined)`.
- **Automated proof:** [`apps/api/test/rls-isolation.spec.ts`](../../apps/api/test/rls-isolation.spec.ts) connects as `kvit_app` and asserts role flags, `FORCE RLS`, `0` rows across all 5 tables when `app.current_user_id` is unset or belongs to an outsider, SQLSTATE `42501` on cross-group `INSERT INTO expenses`, and post-invite visibility.

## Redis 7 Sessions & Distributed Throttling

- **Sessions (`AuthService` / `AuthController`):** 32-byte random opaque cookie `kvit_sid` stored in Redis as `kvit:sess:<sha256(token)>` with JSON `{ id, email, name }` and `SETEX` TTL (`SESSION_TTL_DAYS`, default 14d). Re-login, registration, and demo login revoke any previous `kvit_sid` key to block session fixation.
- **Rate limiting ([`RedisThrottlerStorage`](../../apps/api/src/redis/redis-throttler.storage.ts)):** stores counters at `kvit:rl:<throttlerName>:<key>` via an atomic Lua script (`INCR`, `PTTL`, `PEXPIRE`, block duration).
- **Healthcheck (`GET /api/v1/health`):** pings both Postgres (`SELECT 1`) and Redis (`PING`), returning `503` if either dependency is degraded.

## How to Apply

- Always wrap group-scoped queries in `RlsContextService.runAsUser(userId, ...)`.
- Never run the API server as `kvit` or a superuser, and never grant `BYPASSRLS` to `kvit_app`.
- When adding a new group-scoped table, add a dedicated single-table migration plus `ENABLE` + `FORCE ROW LEVEL SECURITY` policies, and update `RLS_PROTECTED_TABLES` in `RlsStartupCheckService` and `apps/api/test/rls-isolation.spec.ts`.
