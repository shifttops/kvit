# Kvit — Workspace Rules

Kvit (`kvit.cupworks.dev`) is a shared expense and trip settlement web app built as a `pnpm` monorepo with two isolated apps:

| Path | Stack | Local dev port | Role |
|---|---|---|---|
| `apps/api` | NestJS 11, TypeORM, PostgreSQL 16 | `3140` | All domain logic, auth, sessions, ledger calculations, migrations |
| `apps/web` | Next.js 16 (App Router), Tailwind CSS 4, shadcn/ui, FSD | `3040` | Responsive UI (mobile + desktop), talks to API via `/api/v1/*` |

Local PostgreSQL runs on `127.0.0.1:5440` (`kvit` / `kvit` / `kvit_dev`).

## Non-Negotiable Domain & Security Invariants

1. **Money is always integer kopecks (`amountKopecks: number` / Postgres `INTEGER`).** Never use floating-point types (`float`, `real`, `double precision`, JS decimals) in storage or arithmetic. Format RUB (`₽`) strictly at the UI boundary.
2. **Zero-sum balance invariant.** For every group at any time:
   - `sum(share.amountKopecks) === expense.amountKopecks` for every expense.
   - `sum(member.netBalanceKopecks) === 0` across all group members.
   - Equal split remainder is allocated deterministically (+1 kopeck to the first `total % N` participants sorted by `userId`).
3. **Settlements never alter total group spend.** Recording a debt settlement updates member balances and suggested transfers and appends to operation history, while `totalExpensesKopecks` sums expenses only.
4. **Strict group membership isolation (anti-IDOR).** Every group, expense, and settlement endpoint enforces membership via `GroupMemberGuard`. Payer and all split participants must belong to the target group. Public invite preview (`GET /api/v1/invites/:token`) returns only group name and member count — never expenses or member lists.
5. **Auth & session safety.** Passwords hashed with Node `crypto.scrypt` + random salt + `timingSafeEqual`. Sessions stored hashed (SHA-256) in PostgreSQL and delivered via `HttpOnly; SameSite=Lax` cookie (`Secure` in production). Rate-limit auth and invite endpoints.
6. **Contracts flow backend -> frontend.** Authoritative REST contract lives in `docs/api/contract.md`. Schema changes go through TypeORM migrations (`synchronize: false` always).

## Skills & Hooks

- `.agents/skills/verify-math-invariants/` — run before claiming ledger/calculation work done.
- `.agents/skills/security-check/` — run before merging auth, membership, invite, or Docker changes.
- `.agents/skills/verify-visually/` — run the app, inspect desktop (1440px) and mobile (375px) screenshots.
- `.agents/skills/commit-and-stop/` — local commits only; never push without explicit user instruction.
- `.agents/hooks/` — PreToolUse guards (both Claude Code and `agy`) blocking `.env` secret leaks, floating-point money columns, and destructive git operations.

## Where Truth Lives

1. `AGENTS.md` (this file) — workspace invariants & ports.
2. `apps/api/AGENTS.md` & `apps/web/AGENTS.md` — stack-specific rules (NestJS / Next.js FSD + shadcn MCP).
3. `docs/api/contract.md` — REST API contract.
4. `docs/architecture/overview.md` — entities, lifecycle, scaling notes.
5. `docs/knowledge/` — versioned engineering decisions (never rely on private tool memory).

## Commands

```bash
pnpm --filter @kvit/api typecheck && pnpm --filter @kvit/api lint && pnpm --filter @kvit/api test && pnpm --filter @kvit/api build
pnpm --filter @kvit/web typecheck && pnpm --filter @kvit/web lint && pnpm --filter @kvit/web build
```
