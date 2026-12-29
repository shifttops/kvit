---
name: security-check
description: Pre-merge security gate for Kvit covering auth, sessions, IDOR/membership isolation, cross-group injection, invite tokens, rate limits, and Docker/Nginx hardening.
---

# Kvit Security Check

Audit changed files before release:

1. **Auth & Sessions:**
   - Passwords hashed with `crypto.scrypt` + per-user random salt and compared with `crypto.timingSafeEqual`.
   - Login returns generic invalid-credentials error (no account enumeration).
   - Session tokens are 32-byte random (`crypto.randomBytes(32)`), stored as SHA-256 hash in PostgreSQL, delivered in `HttpOnly; SameSite=Lax` cookie (`Secure` when `NODE_ENV=production`).
   - Auth and invite join endpoints are rate-limited (`@nestjs/throttler`).
2. **Access Control & Anti-IDOR:**
   - Every `/api/v1/groups/:groupId*` route requires `AuthGuard` + `GroupMemberGuard`.
   - `paidByUserId`, manual/equal split `participantIds`, and settlement `fromUserId`/`toUserId` are validated against actual members of `:groupId`.
   - Expense delete restricted to expense author or group owner; invite rotation restricted to group owner.
   - `GET /api/v1/invites/:token` exposes only group name and member count (no expenses, no member emails).
3. **Input, Headers & Infra:**
   - Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
   - `helmet` enabled; `server_tokens off` in Nginx; production ports bound to `127.0.0.1` behind Traefik.
   - Zero secrets committed to git; `.env` gitignored; `.env.example` uses safe placeholders.
