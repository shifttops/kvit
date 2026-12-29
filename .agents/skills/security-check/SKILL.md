---
name: security-check
description: Pre-merge security gate for Kvit covering auth, Redis sessions/throttling, PostgreSQL FORCE RLS & privilege hardening, IDOR/membership isolation, CSRF guards, invite privacy, and Docker/Nginx/Traefik hardening.
---

# Kvit Security Check

Audit changed files before release:

1. **Auth, Redis Sessions & Rate Limiting:**
   - Passwords hashed with `crypto.scrypt` (`N=32768`, 16-byte random salt) and compared with `crypto.timingSafeEqual`; dummy verification runs when email is not found.
   - Login returns a generic invalid-credentials error (no account enumeration); `users` enforces case-insensitive email uniqueness (`uq_users_email_lower`).
   - Session tokens are 32-byte random (`crypto.randomBytes(32)`), stored as SHA-256 keys (`kvit:sess:<sha256>`) in Redis 7 with native TTL, and delivered in `HttpOnly; SameSite=Lax` cookie (`Secure` when `COOKIE_SECURE=true` or `NODE_ENV=production`).
   - `j:` cookie guard: `readSessionCookie` and `AuthService.resolveSession`/`revokeSession` reject non-string values (e.g. `cookie-parser` JSON objects like `kvit_sid=j:{"length":16}`), returning `401` on protected endpoints and `204` on logout without throwing `500`.
   - Re-login, registration, and demo login revoke any previous `kvit_sid` session in Redis (anti-session-fixation).
   - `ENABLE_DEMO_LOGIN` defaults to `false` in production (`NODE_ENV=production`) both in `AuthService.isDemoLoginEnabled()` and `compose.prod.yaml` (alongside `SEED_DEMO=false`).
   - Production Redis (`compose.prod.yaml`) runs with `--requirepass "$REDIS_PASSWORD"` and `api` connects with passworded `REDIS_URL`.
   - Distributed rate limiting uses `RedisThrottlerStorage` (atomic Lua script on `kvit:rl:*`), with stricter `@Throttle` limits on auth, invite, and invite-rotation endpoints; `GET /api/v1/health` uses `@SkipThrottle()`.
2. **Access Control, Anti-IDOR & PostgreSQL `FORCE RLS` (Migrations 7 & 8):**
   - Every `/api/v1/groups/:groupId*` route requires `AuthGuard` + `GroupMemberGuard` and runs DB access inside `RlsContextService.runAsUser` (`SET LOCAL app.current_user_id`).
   - All 5 group-scoped tables (`groups`, `group_members`, `expenses`, `expense_shares`, `settlements`) enforce `ENABLE` + `FORCE ROW LEVEL SECURITY`.
   - Migration 8 (`1735460008000-HardenRlsAndPrivileges`) enforces defense-in-depth at the DB layer:
     - Least-privilege `kvit_app` table grants (`users`: `SELECT, INSERT`; `groups`: `SELECT, INSERT, UPDATE`; `group_members`: `SELECT, INSERT`; `expenses`: `SELECT, INSERT, UPDATE, DELETE`; `expense_shares` & `settlements`: `SELECT, INSERT, DELETE`).
     - Fine-grained per-command RLS policies checking group owner/author/recorder and `kvit_user_in_group(...)` on payer/share/settlement participant references.
     - `BEFORE UPDATE` immutability triggers (`trg_groups_immutable_columns`, `trg_expenses_immutable_columns`, `trg_expense_shares_immutable_columns`) raising SQLSTATE `42501`.
     - Regex-validated `kvit_current_user_id()` returning `NULL` cleanly on malformed strings.
     - 1-argument `kvit_join_by_invite(text)` bound to `kvit_current_user_id()` (returns 0 rows if unset).
   - Runtime API connects as `kvit_app` (`NOSUPERUSER NOBYPASSRLS`, non-owner of tables); migration credentials (`MIGRATION_DATABASE_URL`, `DB_APP_PASSWORD`) are `unset` before `exec node dist/main.js`; `RlsStartupCheckService` fails closed on startup (also checking table ownership, privileged built-in roles, active policies, and tautology policies).
   - `paidByUserId`, manual/equal split `participantIds`/`shares`, and settlement `fromUserId`/`toUserId` are validated against actual members of `:groupId`.
   - `PATCH /groups/:groupId/expenses/:expenseId` acquires a `FOR UPDATE` (`pessimistic_write`) row lock before replacing shares.
   - Expense edit/delete restricted to expense author or group owner; settlement delete to recorder or group owner; group edit & invite rotation to group owner only.
   - Privacy: `GroupDetailDto.members` never exposes `email`; `GET /api/v1/invites/:token` calls `SECURITY DEFINER` `kvit_preview_invite` and returns only 3 safe fields (`name`, `description`, `memberCount`, no `groupId`).
   - Run `pnpm --filter @kvit/api test` and `pnpm --filter @kvit/api test:e2e` to verify all unit suites plus `apps/api/test/access-control.spec.ts` and `apps/api/test/rls-isolation.spec.ts`.
3. **CSRF, Input, Headers & Infra:**
   - Mutating requests (`POST`/`PATCH`/`PUT`/`DELETE`) reject unknown `Origin`, `Sec-Fetch-Site: cross-site` or `same-site`, and cookie-authenticated requests lacking both valid `Origin` and `Sec-Fetch-Site: same-origin` (`403`), as well as any non-`application/json` `Content-Type` or non-empty body without `Content-Type` (`415`).
   - Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` and `GlobalExceptionFilter` (maps `PayloadTooLargeError` to `413`, strips query strings from `path`, never leaks internal errors on `500`).
   - `helmet` enabled; Nginx sets `Cache-Control: no-store` on `/api/`, `server_tokens off`, `client_max_body_size 1m`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`; Traefik enforces HTTPS redirect and HSTS (`31536000` + `includeSubdomains`).
   - Production Nginx bound to `127.0.0.1` behind Traefik; Postgres & Redis on internal Docker network only; `GET /api/v1/health` checks both Postgres and Redis (`503` if degraded).
   - Zero secrets committed to git; `.env` gitignored; `.env.example` uses safe placeholders.
