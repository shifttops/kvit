import { CATEGORY_LABELS, type ExpenseCategory } from '../common/categories';

export type ShareAllocation = {
  userId: string;
  amountKopecks: number;
};

export type LedgerMember = {
  userId: string;
  name: string;
};

export type LedgerExpense = {
  id: string;
  category: ExpenseCategory;
  amountKopecks: number;
  paidByUserId: string;
  shares: ShareAllocation[];
};

export type LedgerSettlement = {
  id: string;
  fromUserId: string;
  toUserId: string;
  amountKopecks: number;
};

export type MemberBalance = {
  userId: string;
  name: string;
  paidKopecks: number;
  shareKopecks: number;
  settledOutKopecks: number;
  settledInKopecks: number;
  netBalanceKopecks: number;
};

export type SuggestedTransfer = {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amountKopecks: number;
};

export type CategoryBreakdownItem = {
  category: ExpenseCategory;
  label: string;
  totalKopecks: number;
  count: number;
  sharePercent: number;
};

export type GroupLedgerSummary = {
  totalExpensesKopecks: number;
  expensesCount: number;
  settlementsCount: number;
  categoryBreakdown: CategoryBreakdownItem[];
  balances: MemberBalance[];
  transfers: SuggestedTransfer[];
};

export function splitEqual(totalKopecks: number, participantIds: string[]): ShareAllocation[] {
  if (!Number.isInteger(totalKopecks) || totalKopecks <= 0) {
    throw new Error('Сумма расхода должна быть целым положительным числом копеек');
  }

  const uniqueIds = Array.from(new Set(participantIds)).sort((a, b) => a.localeCompare(b));
  if (uniqueIds.length === 0) {
    throw new Error('Нужно выбрать хотя бы одного участника для деления расхода');
  }

  const base = Math.floor(totalKopecks / uniqueIds.length);
  const remainder = totalKopecks % uniqueIds.length;

  return uniqueIds.map((userId, index) => ({
    userId,
    amountKopecks: base + (index < remainder ? 1 : 0),
  }));
}

export function validateManualSplit(
  totalKopecks: number,
  shares: ShareAllocation[]
): ShareAllocation[] {
  if (!Number.isInteger(totalKopecks) || totalKopecks <= 0) {
    throw new Error('Сумма расхода должна быть целым положительным числом копеек');
  }
  if (shares.length === 0) {
    throw new Error('Укажите доли хотя бы для одного участника');
  }

  const seen = new Set<string>();
  let sum = 0;

  for (const share of shares) {
    if (seen.has(share.userId)) {
      throw new Error('Участник указан в делении дважды');
    }
    if (!Number.isInteger(share.amountKopecks) || share.amountKopecks < 0) {
      throw new Error('Доля участника не может быть отрицательной');
    }
    seen.add(share.userId);
    sum += share.amountKopecks;
  }

  if (sum !== totalKopecks) {
    throw new Error('Сумма долей должна точно совпадать с общей суммой расхода');
  }

  return shares.filter((s) => s.amountKopecks > 0);
}

export function simplifyDebts(
  balances: Array<{ userId: string; name: string; netBalanceKopecks: number }>
): SuggestedTransfer[] {
  const debtors: Array<{ userId: string; name: string; amount: number }> = [];
  const creditors: Array<{ userId: string; name: string; amount: number }> = [];

  for (const member of balances) {
    if (member.netBalanceKopecks < 0) {
      debtors.push({
        userId: member.userId,
        name: member.name,
        amount: -member.netBalanceKopecks,
      });
    } else if (member.netBalanceKopecks > 0) {
      creditors.push({
        userId: member.userId,
        name: member.name,
        amount: member.netBalanceKopecks,
      });
    }
  }

  const transfers: SuggestedTransfer[] = [];

  // Phase 1: Cancel exact-amount pairs first to avoid unnecessary splits.
  for (let i = debtors.length - 1; i >= 0; i--) {
    const exactCreditorIdx = creditors.findIndex((c) => c.amount === debtors[i].amount);
    if (exactCreditorIdx !== -1) {
      const debtor = debtors.splice(i, 1)[0];
      const creditor = creditors.splice(exactCreditorIdx, 1)[0];
      transfers.push({
        fromUserId: debtor.userId,
        fromUserName: debtor.name,
        toUserId: creditor.userId,
        toUserName: creditor.name,
        amountKopecks: debtor.amount,
      });
    }
  }

  // Phase 2: Greedily match largest remaining debtor with largest remaining creditor.
  const sortDesc = (a: { amount: number; userId: string }, b: { amount: number; userId: string }) =>
    b.amount - a.amount || a.userId.localeCompare(b.userId);

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(sortDesc);
    creditors.sort(sortDesc);

    const debtor = debtors[0];
    const creditor = creditors[0];
    const settled = Math.min(debtor.amount, creditor.amount);

    transfers.push({
      fromUserId: debtor.userId,
      fromUserName: debtor.name,
      toUserId: creditor.userId,
      toUserName: creditor.name,
      amountKopecks: settled,
    });

    debtor.amount -= settled;
    creditor.amount -= settled;

    if (debtor.amount === 0) debtors.shift();
    if (creditor.amount === 0) creditors.shift();
  }

  return transfers.sort(
    (a, b) =>
      b.amountKopecks - a.amountKopecks ||
      a.fromUserName.localeCompare(b.fromUserName) ||
      a.toUserName.localeCompare(b.toUserName)
  );
}

export function calculateGroupSummary(
  members: LedgerMember[],
  expenses: LedgerExpense[],
  settlements: LedgerSettlement[]
): GroupLedgerSummary {
  const balanceMap = new Map<string, MemberBalance>();

  for (const m of members) {
    balanceMap.set(m.userId, {
      userId: m.userId,
      name: m.name,
      paidKopecks: 0,
      shareKopecks: 0,
      settledOutKopecks: 0,
      settledInKopecks: 0,
      netBalanceKopecks: 0,
    });
  }

  const categoryTotals = new Map<ExpenseCategory, { totalKopecks: number; count: number }>();
  let totalExpensesKopecks = 0;

  for (const expense of expenses) {
    totalExpensesKopecks += expense.amountKopecks;

    const catEntry = categoryTotals.get(expense.category) ?? { totalKopecks: 0, count: 0 };
    catEntry.totalKopecks += expense.amountKopecks;
    catEntry.count += 1;
    categoryTotals.set(expense.category, catEntry);

    const payer = balanceMap.get(expense.paidByUserId);
    if (payer) {
      payer.paidKopecks += expense.amountKopecks;
    }

    for (const share of expense.shares) {
      const participant = balanceMap.get(share.userId);
      if (participant) {
        participant.shareKopecks += share.amountKopecks;
      }
    }
  }

  for (const settlement of settlements) {
    const fromMember = balanceMap.get(settlement.fromUserId);
    const toMember = balanceMap.get(settlement.toUserId);
    if (fromMember) {
      fromMember.settledOutKopecks += settlement.amountKopecks;
    }
    if (toMember) {
      toMember.settledInKopecks += settlement.amountKopecks;
    }
  }

  const balances = Array.from(balanceMap.values())
    .map((b) => ({
      ...b,
      netBalanceKopecks: b.paidKopecks - b.shareKopecks + b.settledOutKopecks - b.settledInKopecks,
    }))
    .sort((a, b) => b.netBalanceKopecks - a.netBalanceKopecks || a.name.localeCompare(b.name));

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(categoryTotals.entries())
    .map(([category, stats]) => ({
      category,
      label: CATEGORY_LABELS[category],
      totalKopecks: stats.totalKopecks,
      count: stats.count,
      sharePercent:
        totalExpensesKopecks > 0
          ? Math.round((stats.totalKopecks / totalExpensesKopecks) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.totalKopecks - a.totalKopecks);

  const transfers = simplifyDebts(balances);

  return {
    totalExpensesKopecks,
    expensesCount: expenses.length,
    settlementsCount: settlements.length,
    categoryBreakdown,
    balances,
    transfers,
  };
}
