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

  it('deterministically splits 1 kopeck across 3 users as [1, 0, 0] with zero-sum balances', () => {
    const shares = splitEqual(1, ['u-sasha', 'u-petya', 'u-dima']);
    const shuffledShares = splitEqual(1, ['u-petya', 'u-dima', 'u-sasha']);

    expect(shares).toEqual([
      { userId: 'u-dima', amountKopecks: 1 },
      { userId: 'u-petya', amountKopecks: 0 },
      { userId: 'u-sasha', amountKopecks: 0 },
    ]);
    expect(shuffledShares).toEqual(shares);
    expect(shares.map((s) => s.amountKopecks)).toEqual([1, 0, 0]);
    expect(shares.reduce((acc, s) => acc + s.amountKopecks, 0)).toBe(1);

    const summary = calculateGroupSummary(
      members,
      [
        {
          id: 'e-one-kopeck',
          category: 'other',
          amountKopecks: 1,
          paidByUserId: 'u-sasha',
          shares,
        },
      ],
      []
    );

    const balanceSum = summary.balances.reduce((acc, b) => acc + b.netBalanceKopecks, 0);
    expect(balanceSum).toBe(0);
    expect(summary.transfers).toEqual([
      {
        fromUserId: 'u-dima',
        fromUserName: 'Дима',
        toUserId: 'u-sasha',
        toUserName: 'Саша',
        amountKopecks: 1,
      },
    ]);
  });

  it('throws when calculateGroupSummary receives corrupted expense shares or unknown members', () => {
    expect(() =>
      calculateGroupSummary(
        members,
        [
          {
            id: 'e-bad-sum',
            category: 'food',
            amountKopecks: 10_000,
            paidByUserId: 'u-sasha',
            shares: [
              { userId: 'u-sasha', amountKopecks: 5_000 },
              { userId: 'u-petya', amountKopecks: 4_000 },
            ],
          },
        ],
        []
      )
    ).toThrow(/e-bad-sum/);

    expect(() =>
      calculateGroupSummary(
        members,
        [
          {
            id: 'e-unknown-payer',
            category: 'food',
            amountKopecks: 10_000,
            paidByUserId: 'u-ghost',
            shares: [{ userId: 'u-sasha', amountKopecks: 10_000 }],
          },
        ],
        []
      )
    ).toThrow(/u-ghost/);

    expect(() =>
      calculateGroupSummary(
        members,
        [
          {
            id: 'e-unknown-share',
            category: 'food',
            amountKopecks: 10_000,
            paidByUserId: 'u-sasha',
            shares: [{ userId: 'u-ghost', amountKopecks: 10_000 }],
          },
        ],
        []
      )
    ).toThrow(/u-ghost/);

    expect(() =>
      calculateGroupSummary(
        members,
        [],
        [
          {
            id: 's-unknown-from',
            fromUserId: 'u-ghost',
            toUserId: 'u-sasha',
            amountKopecks: 5_000,
          },
        ]
      )
    ).toThrow(/u-ghost/);

    expect(() =>
      calculateGroupSummary(
        members,
        [],
        [
          {
            id: 's-unknown-to',
            fromUserId: 'u-sasha',
            toUserId: 'u-ghost',
            amountKopecks: 5_000,
          },
        ]
      )
    ).toThrow(/u-ghost/);
  });

  it('produces identical transfers from simplifyDebts regardless of member input order', () => {
    const baseBalances = [
      { userId: 'u-1', name: 'Аня', netBalanceKopecks: -50_000 },
      { userId: 'u-2', name: 'Боря', netBalanceKopecks: -50_000 },
      { userId: 'u-3', name: 'Вася', netBalanceKopecks: -20_000 },
      { userId: 'u-4', name: 'Гена', netBalanceKopecks: 50_000 },
      { userId: 'u-5', name: 'Даша', netBalanceKopecks: 70_000 },
    ];

    const expected = [
      {
        fromUserId: 'u-1',
        fromUserName: 'Аня',
        toUserId: 'u-4',
        toUserName: 'Гена',
        amountKopecks: 50_000,
      },
      {
        fromUserId: 'u-2',
        fromUserName: 'Боря',
        toUserId: 'u-5',
        toUserName: 'Даша',
        amountKopecks: 50_000,
      },
      {
        fromUserId: 'u-3',
        fromUserName: 'Вася',
        toUserId: 'u-5',
        toUserName: 'Даша',
        amountKopecks: 20_000,
      },
    ];

    const permutations = [
      baseBalances,
      [...baseBalances].reverse(),
      [baseBalances[2], baseBalances[4], baseBalances[1], baseBalances[0], baseBalances[3]],
      [baseBalances[1], baseBalances[3], baseBalances[0], baseBalances[4], baseBalances[2]],
      [baseBalances[4], baseBalances[1], baseBalances[2], baseBalances[3], baseBalances[0]],
    ];

    for (const input of permutations) {
      expect(simplifyDebts(input)).toEqual(expected);
    }
  });

  it('rejects non-safe-integer kopeck amounts and breaks balance ties by name then userId', () => {
    const unsafeInt = Number.MAX_SAFE_INTEGER + 1;

    expect(() => splitEqual(unsafeInt, ['u-sasha'])).toThrow();
    expect(() =>
      validateManualSplit(unsafeInt, [{ userId: 'u-sasha', amountKopecks: unsafeInt }])
    ).toThrow();
    expect(() =>
      validateManualSplit(100, [{ userId: 'u-sasha', amountKopecks: unsafeInt }])
    ).toThrow();
    expect(() =>
      simplifyDebts([{ userId: 'u-sasha', name: 'Саша', netBalanceKopecks: unsafeInt }])
    ).toThrow();

    const sameNameMembers = [
      { userId: 'u-2', name: 'Саша' },
      { userId: 'u-1', name: 'Саша' },
    ];
    const summary = calculateGroupSummary(sameNameMembers, [], []);
    expect(summary.balances.map((b) => b.userId)).toEqual(['u-1', 'u-2']);
  });

  it('throws when simplifyDebts receives non-zero-sum net balances', () => {
    expect(() =>
      simplifyDebts([
        { userId: 'u-1', name: 'Аня', netBalanceKopecks: -50_000 },
        { userId: 'u-2', name: 'Боря', netBalanceKopecks: 40_000 },
      ])
    ).toThrow('Сумма нетто-балансов участников должна равняться нулю');

    expect(() =>
      simplifyDebts([
        { userId: 'u-1', name: 'Аня', netBalanceKopecks: -10_000 },
        { userId: 'u-2', name: 'Боря', netBalanceKopecks: 25_000 },
      ])
    ).toThrow('Сумма нетто-балансов участников должна равняться нулю');
  });
});
