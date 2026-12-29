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

function compareCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function assertSafeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Переполнение целого числа копеек (${label}): ${value}`);
  }
  return value;
}

export function splitEqual(totalKopecks: number, participantIds: string[]): ShareAllocation[] {
  if (!Number.isSafeInteger(totalKopecks) || totalKopecks <= 0) {
    throw new Error('Сумма расхода должна быть целым положительным числом копеек');
  }

  const uniqueIds = Array.from(new Set(participantIds)).sort(compareCodePoint);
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
  if (!Number.isSafeInteger(totalKopecks) || totalKopecks <= 0) {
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
    if (!Number.isSafeInteger(share.amountKopecks) || share.amountKopecks < 0) {
      throw new Error('Доля участника не может быть отрицательной');
    }
    seen.add(share.userId);
    sum = assertSafeInteger(sum + share.amountKopecks, 'manualSum');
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
  let totalDebtors = 0;
  let totalCreditors = 0;

  for (const member of balances) {
    if (!Number.isSafeInteger(member.netBalanceKopecks)) {
      throw new Error(
        `Некорректный баланс участника ${member.userId}: ${member.netBalanceKopecks}`
      );
    }

    if (member.netBalanceKopecks < 0) {
      const amount = assertSafeInteger(-member.netBalanceKopecks, 'debtorAmount');
      totalDebtors = assertSafeInteger(totalDebtors + amount, 'totalDebtors');
      debtors.push({
        userId: member.userId,
        name: member.name,
        amount,
      });
    } else if (member.netBalanceKopecks > 0) {
      totalCreditors = assertSafeInteger(
        totalCreditors + member.netBalanceKopecks,
        'totalCreditors'
      );
      creditors.push({
        userId: member.userId,
        name: member.name,
        amount: member.netBalanceKopecks,
      });
    }
  }

  if (totalDebtors !== totalCreditors) {
    throw new Error(
      `Сумма нетто-балансов участников должна равняться нулю (долги: ${totalDebtors}, переплаты: ${totalCreditors})`
    );
  }

  const sortDesc = (a: { amount: number; userId: string }, b: { amount: number; userId: string }) =>
    b.amount - a.amount || compareCodePoint(a.userId, b.userId);

  debtors.sort(sortDesc);
  creditors.sort(sortDesc);

  const transfers: SuggestedTransfer[] = [];

  // Phase 1: Cancel exact-amount pairs first to avoid unnecessary splits.
  let i = 0;
  while (i < debtors.length) {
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
    } else {
      i += 1;
    }
  }

  // Phase 2: Greedily match largest remaining debtor with largest remaining creditor.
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
      compareCodePoint(a.fromUserName, b.fromUserName) ||
      compareCodePoint(a.toUserName, b.toUserName) ||
      compareCodePoint(a.fromUserId, b.fromUserId) ||
      compareCodePoint(a.toUserId, b.toUserId)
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
    if (!Number.isSafeInteger(expense.amountKopecks) || expense.amountKopecks <= 0) {
      throw new Error(`Некорректная сумма расхода ${expense.id}: ${expense.amountKopecks}`);
    }

    const payer = balanceMap.get(expense.paidByUserId);
    if (!payer) {
      throw new Error(
        `Плательщик расхода ${expense.id} (${expense.paidByUserId}) не найден среди участников группы`
      );
    }

    let sharesSum = 0;
    for (const share of expense.shares) {
      if (!Number.isSafeInteger(share.amountKopecks) || share.amountKopecks < 0) {
        throw new Error(
          `Некорректная доля участника ${share.userId} в расходе ${expense.id}: ${share.amountKopecks}`
        );
      }

      const participant = balanceMap.get(share.userId);
      if (!participant) {
        throw new Error(
          `Участник доли ${share.userId} в расходе ${expense.id} не найден среди участников группы`
        );
      }

      sharesSum = assertSafeInteger(sharesSum + share.amountKopecks, 'sharesSum');
      participant.shareKopecks = assertSafeInteger(
        participant.shareKopecks + share.amountKopecks,
        'shareKopecks'
      );
    }

    if (sharesSum !== expense.amountKopecks) {
      throw new Error(
        `Сумма долей расхода ${expense.id} (${sharesSum}) не совпадает с суммой расхода (${expense.amountKopecks})`
      );
    }

    totalExpensesKopecks = assertSafeInteger(
      totalExpensesKopecks + expense.amountKopecks,
      'totalExpensesKopecks'
    );

    const catEntry = categoryTotals.get(expense.category) ?? { totalKopecks: 0, count: 0 };
    catEntry.totalKopecks = assertSafeInteger(
      catEntry.totalKopecks + expense.amountKopecks,
      'categoryTotal'
    );
    catEntry.count += 1;
    categoryTotals.set(expense.category, catEntry);

    payer.paidKopecks = assertSafeInteger(payer.paidKopecks + expense.amountKopecks, 'paidKopecks');
  }

  for (const settlement of settlements) {
    if (!Number.isSafeInteger(settlement.amountKopecks) || settlement.amountKopecks <= 0) {
      throw new Error(`Некорректная сумма расчёта ${settlement.id}: ${settlement.amountKopecks}`);
    }

    const fromMember = balanceMap.get(settlement.fromUserId);
    if (!fromMember) {
      throw new Error(
        `Отправитель расчёта ${settlement.id} (${settlement.fromUserId}) не найден среди участников группы`
      );
    }

    const toMember = balanceMap.get(settlement.toUserId);
    if (!toMember) {
      throw new Error(
        `Получатель расчёта ${settlement.id} (${settlement.toUserId}) не найден среди участников группы`
      );
    }

    fromMember.settledOutKopecks = assertSafeInteger(
      fromMember.settledOutKopecks + settlement.amountKopecks,
      'settledOutKopecks'
    );
    toMember.settledInKopecks = assertSafeInteger(
      toMember.settledInKopecks + settlement.amountKopecks,
      'settledInKopecks'
    );
  }

  const balances = Array.from(balanceMap.values())
    .map((b) => {
      const paidMinusShare = assertSafeInteger(b.paidKopecks - b.shareKopecks, 'netByUser');
      const withSettledOut = assertSafeInteger(paidMinusShare + b.settledOutKopecks, 'netByUser');
      const netBalanceKopecks = assertSafeInteger(withSettledOut - b.settledInKopecks, 'netByUser');
      return {
        ...b,
        netBalanceKopecks,
      };
    })
    .sort(
      (a, b) =>
        b.netBalanceKopecks - a.netBalanceKopecks ||
        compareCodePoint(a.name, b.name) ||
        compareCodePoint(a.userId, b.userId)
    );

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
    .sort((a, b) => b.totalKopecks - a.totalKopecks || compareCodePoint(a.category, b.category));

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
