---
name: money-in-kopecks
description: Store and compute all RUB amounts in integer kopecks with deterministic largest-remainder equal split
type: project
updated: 2026-12-29
---

All monetary amounts in Kvit are stored in PostgreSQL as integer kopecks (`INTEGER` with `CHECK > 0` on expenses/settlements, `CHECK >= 0` on shares) and passed across the REST API as `amountKopecks`.

**Why:** IEEE-754 floating-point arithmetic (`0.1 + 0.2 !== 0.3` or `100 / 3 = 33.3333...`) drifts balances away from zero and breaks the zero-sum group invariant (`sum(balances) === 0`).

**How to apply:**
- Input forms accept rubles (`1500` or `1500.50`) and convert to integer kopecks (`Math.round(val * 100)`) before submitting.
- Equal split uses `floor(total / n)` and assigns `+1` kopeck to the first `total % n` participants sorted ascending by `userId` so shares are 100% deterministic and always sum to `total`.
- Enforced at agent edit time by `.agents/hooks/guard-secrets-and-money.mjs`.
