---
name: security-check
description: Pre-merge security gate for Kvit covering auth, Redis sessions/throttling, PostgreSQL FORCE RLS, IDOR/membership isolation, CSRF guards, invite privacy, and Docker/Nginx/Traefik hardening.
---

# Kvit Security Check

Audit changed files before release:

1. **Auth, Redis Sessions & Rate Limiting:**
   - Passwords hashed with `crypto.scrypt` (`N=32768`, 16-byte random salt) and compared with `crypto.timingSafeEqual`; dummy verification runs when email is not found.
   - Login returns a generic invalid-credentials error (no account enumeration).
   - Session tokens are 32-byte random (`crypto.randomBytes(32)`), stored as SHA-256 keys (`kvit:sess:<sha256>`) in Redis 7 with native TTL, and delivered in `HttpOnly; SameSite=Lax` cookie (`Secure` when `COOKIE_SECURE=true` or `NODE_ENV=production`).
   - Re-login, registration, and demo login revoke any previous `kvit_sid` session in Redis (anti-session-fixation).
   - Distributed rate limiting uses `RedisThrottlerStorage` (atomic Lua script on `kvit:rl:*`), with stricter `@Throttle` limits on auth and invite endpoints.
2. **Access Control, Anti-IDOR & PostgreSQL `FORCE RLS`:**
   - Every `/api/v1/groups/:groupId*` route requires `AuthGuard` + `GroupMemberGuard` and runs DB access inside `RlsContextService.runAsUser` (`SET LOCAL app.current_user_id`).
   - All 5 group-scoped tables (`groups`, `group_members`, `expenses`, `expense_shares`, `settlements`) enforce `ENABLE` + `FORCE ROW LEVEL SECURITY`.
   - Runtime API connects as `kvit_app` (`NOSUPERUSER NOBYPASSRLS`); migration credentials (`MIGRATION_DATABASE_URL`, `DB_APP_PASSWORD`) are `unset` before `exec node dist/main.js`; `RlsStartupCheckService` fails closed on startup.
   - `paidByUserId`, manual/equal split `participantIds`/`shares`, and settlement `fromUserId`/`toUserId` are validated against actual members of `:groupId`.
   - `PATCH /groups/:groupId/expenses/:expenseId` acquires a `FOR UPDATE` (`pessimistic_write`) row lock before replacing shares.
   - Expense edit/delete restricted to expense author or group owner; settlement delete to recorder or group owner; group edit & invite rotation to group owner only.
   - Privacy: `GroupDetailDto.members` never exposes `email`; `GET /api/v1/invites/:token` calls `SECURITY DEFINER` `kvit_preview_invite` and returns only 4 safe fields (`groupId`, `name`, `description`, `memberCount`).
   - Run `pnpm --filter @kvit/api test:e2e` to verify both `apps/api/test/access-control.spec.ts` and `apps/api/test/rls-isolation.spec.ts` pass.
3. **CSRF, Input, Headers & Infra:**
   - Mutating requests (`POST`/`PATCH`/`PUT`/`DELETE`) reject unknown `Origin` and `Sec-Fetch-Site: cross-site` (`403`) as well as HTML form `Content-Type`s (`415`).
   - Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
   - `helmet` enabled; Nginx sets `server_tokens off`, `client_max_body_size 1m`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`; Traefik enforces HTTPS redirect and HSTS (`31536000` + `includeSubdomains`).
   - Production Nginx bound to `127.0.0.1` behind Traefik; Postgres & Redis on internal Docker network only; `GET /api/v1/health` checks both Postgres and Redis (`503` if degraded).
   - Zero secrets committed to git; `.env` gitignored; `.env.example` uses safe placeholders.
