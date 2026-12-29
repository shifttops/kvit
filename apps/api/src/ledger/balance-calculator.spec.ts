import {
  calculateGroupSummary,
  simplifyDebts,
  splitEqual,
  validateManualSplit,
} from './balance-calculator';

describe('Kvit balance calculator', () => {
  const members = [
    { userId: 'u-sasha', name: 'Саша' },
    { userId: 'u-petya', name: 'Петя' },
    { userId: 'u-dima', name: 'Дима' },
  ];

  it('computes the Minsk reference scenario before and after settlement', () => {
    const expenses = [
      {
        id: 'e-dinner',
        category: 'food' as const,
        amountKopecks: 600_000,
        paidByUserId: 'u-sasha',
        shares: splitEqual(600_000, ['u-sasha', 'u-dima']),
      },
      {
        id: 'e-tickets',
        category: 'tickets' as const,
        amountKopecks: 600_000,
        paidByUserId: 'u-petya',
        shares: splitEqual(600_000, ['u-petya', 'u-sasha']),
      },
      {
        id: 'e-taxi',
        category: 'transport' as const,
        amountKopecks: 150_000,
        paidByUserId: 'u-dima',
        shares: validateManualSplit(150_000, [
          { userId: 'u-dima', amountKopecks: 50_000 },
          { userId: 'u-petya', amountKopecks: 100_000 },
        ]),
      },
    ];

    const before = calculateGroupSummary(members, expenses, []);

    expect(before.totalExpensesKopecks).toBe(1_350_000);
    expect(before.balances.find((b) => b.userId === 'u-sasha')?.netBalanceKopecks).toBe(0);
    expect(before.balances.find((b) => b.userId === 'u-petya')?.netBalanceKopecks).toBe(200_000);
    expect(before.balances.find((b) => b.userId === 'u-dima')?.netBalanceKopecks).toBe(-200_000);
    expect(before.transfers).toEqual([
      {
        fromUserId: 'u-dima',
        fromUserName: 'Дима',
        toUserId: 'u-petya',
        toUserName: 'Петя',
        amountKopecks: 200_000,
      },
    ]);

    const after = calculateGroupSummary(members, expenses, [
      {
        id: 's-1',
        fromUserId: 'u-dima',
        toUserId: 'u-petya',
        amountKopecks: 200_000,
      },
    ]);

    expect(after.totalExpensesKopecks).toBe(1_350_000);
    expect(after.transfers).toEqual([]);
    for (const b of after.balances) {
      expect(b.netBalanceKopecks).toBe(0);
    }
  });

  it('edge case 1: preserves exact sum on indivisible equal split (100 RUB / 3)', () => {
    // 100 RUB = 10 000 kopecks divided among 3 people -> 3334 + 3333 + 3333 = 10 000 kopecks.
    const shares = splitEqual(10_000, ['u-sasha', 'u-petya', 'u-dima']);
    const shareSum = shares.reduce((acc, s) => acc + s.amountKopecks, 0);

    expect(shareSum).toBe(10_000);
    expect(shares.map((s) => s.amountKopecks)).toEqual([3334, 3333, 3333]);

    const summary = calculateGroupSummary(
      members,
      [
        {
          id: 'e-coffee',
          category: 'food',
          amountKopecks: 10_000,
          paidByUserId: 'u-sasha',
          shares,
        },
      ],
      []
    );

    const balanceSum = summary.balances.reduce((acc, b) => acc + b.netBalanceKopecks, 0);
    expect(balanceSum).toBe(0);

    const transferSum = summary.transfers.reduce((acc, t) => acc + t.amountKopecks, 0);
    expect(transferSum).toBe(6667);
  });

  it('edge case 2: collapses a circular 3-way mutual debt into zero transfers', () => {
    const expenses = [
      {
        id: 'e-1',
        category: 'food' as const,
        amountKopecks: 100_000,
        paidByUserId: 'u-sasha',
        shares: [{ userId: 'u-petya', amountKopecks: 100_000 }],
      },
      {
        id: 'e-2',
        category: 'food' as const,
        amountKopecks: 100_000,
        paidByUserId: 'u-petya',
        shares: [{ userId: 'u-dima', amountKopecks: 100_000 }],
      },
      {
        id: 'e-3',
        category: 'food' as const,
        amountKopecks: 100_000,
        paidByUserId: 'u-dima',
        shares: [{ userId: 'u-sasha', amountKopecks: 100_000 }],
      },
    ];

    const summary = calculateGroupSummary(members, expenses, []);
    expect(summary.totalExpensesKopecks).toBe(300_000);
    expect(summary.transfers).toEqual([]);
    for (const b of summary.balances) {
      expect(b.netBalanceKopecks).toBe(0);
    }
  });

  it('edge case 3: matches exact-amount debtor/creditor pairs directly before greedy split', () => {
    const transfers = simplifyDebts([
      { userId: 'a', name: 'A', netBalanceKopecks: -50_000 },
      { userId: 'b', name: 'B', netBalanceKopecks: -30_000 },
      { userId: 'c', name: 'C', netBalanceKopecks: 50_000 },
      { userId: 'd', name: 'D', netBalanceKopecks: 30_000 },
    ]);

    expect(transfers).toHaveLength(2);
    expect(transfers).toContainEqual({
      fromUserId: 'a',
      fromUserName: 'A',
      toUserId: 'c',
      toUserName: 'C',
      amountKopecks: 50_000,
    });
    expect(transfers).toContainEqual({
      fromUserId: 'b',
      fromUserName: 'B',
      toUserId: 'd',
      toUserName: 'D',
      amountKopecks: 30_000,
    });
  });

  it('rejects manual splits whose sum does not match the expense total', () => {
    expect(() =>
      validateManualSplit(150_000, [
        { userId: 'u-dima', amountKopecks: 50_000 },
        { userId: 'u-petya', amountKopecks: 90_000 },
      ])
    ).toThrow('Сумма долей должна точно совпадать с общей суммой расхода');
  });
});
