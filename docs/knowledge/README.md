# Kvit — Knowledge Index

Versioned engineering decisions stored in git so any coding agent (Claude Code, Antigravity, Codex) shares identical context without relying on tool-private memory.

- [001 — Integer kopecks & deterministic remainder split](001-money-in-kopecks.md) — why all amounts use integer kopecks and how indivisible equal splits are allocated.
- [002 — PostgreSQL Force RLS & Redis 7 sessions/throttling](002-rls-and-redis-sessions.md) — how role separation, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `SECURITY DEFINER` invite functions, Redis TTL sessions, and Lua rate limiting work together.
