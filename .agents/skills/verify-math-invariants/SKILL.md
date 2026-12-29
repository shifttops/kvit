---
name: verify-math-invariants
description: Use whenever editing expense splitting, balance calculation, or debt simplification in Kvit. Verifies integer kopeck math, zero-sum balances, Minsk reference scenario, and indivisible split edge cases.
---

# Verify Kvit Math Invariants

1. Confirm all monetary columns, DTO fields, and calculations use integer kopecks (`amountKopecks`), never floats.
2. Verify equal split distributes remainder (`total % N`) deterministically (+1 kopeck to first `remainder` sorted participants) so `sum(shares) === amountKopecks`.
3. Verify `sum(memberBalances) === 0` after any sequence of expenses and settlements.
4. Verify settlements update balances and suggested transfers while keeping `totalExpensesKopecks` unchanged.
5. Verify the Minsk reference scenario:
   - Dinner: Sasha 6 000 ₽ (Sasha, Dima equal)
   - Tickets: Petya 6 000 ₽ (Petya, Sasha equal)
   - Taxi: Dima 1 500 ₽ (Dima 500 ₽, Petya 1 000 ₽)
   - Total = 13 500 ₽, Sasha balance = 0, single transfer Dima -> Petya 2 000 ₽.
   - After Dima marks 2 000 ₽ transfer: all balances = 0, total stays 13 500 ₽.
6. Run `pnpm --filter @kvit/api test`.
