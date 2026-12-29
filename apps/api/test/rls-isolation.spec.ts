import { randomBytes, randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AppDataSource, ENTITIES } from '../src/database/data-source';

const RLS_TABLES = [
  'groups',
  'group_members',
  'expenses',
  'expense_shares',
  'settlements',
] as const;

interface RoleCheckRow {
  current_user: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
}

interface TableRlsRow {
  relname: string;
  relrowsecurity: boolean;
  relforcerowsecurity: boolean;
}

interface IdRow {
  id: string;
}

interface InvitePreviewRow {
  name: string;
  description: string | null;
  member_count: number | string;
  already_member: boolean;
  group_id: string | null;
}

interface InviteJoinRow {
  group_id: string;
  joined: boolean;
}

async function expectPgError(
  action: () => Promise<unknown>,
  expectedCode: string,
  messagePattern?: RegExp
): Promise<void> {
  let caught: { code?: string; message?: string } | null = null;
  try {
    await action();
  } catch (err) {
    caught = err as { code?: string; message?: string };
  }
  expect(caught).not.toBeNull();
  expect(caught?.code).toBe(expectedCode);
  if (messagePattern) {
    expect(caught?.message).toMatch(messagePattern);
  }
}

describe('PostgreSQL Row-Level Security (RLS) & Privilege Hardening', () => {
  let appDataSource: DataSource;
  let aliceId: string;
  let charlieId: string;
  let bobId: string;
  let aliceGroupId: string;
  let aliceExpenseId: string;
  let aliceSettlementId: string;
  let inviteToken: string;

  const unique = () => `${Date.now()}-${randomBytes(4).toString('hex')}`;

  beforeAll(async () => {
    const migrationUrl =
      process.env.MIGRATION_DATABASE_URL ?? 'postgresql://kvit:kvit_local_dev@127.0.0.1:5440/kvit';
    const appPassword = process.env.DB_APP_PASSWORD ?? 'kvit_app_local_dev';
    const runtimeUrl = process.env.DATABASE_URL?.includes('kvit_app')
      ? process.env.DATABASE_URL
      : `postgresql://kvit_app:${encodeURIComponent(appPassword)}@127.0.0.1:5440/kvit`;

    AppDataSource.setOptions({ url: migrationUrl });
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    await AppDataSource.runMigrations();

    appDataSource = new DataSource({
      type: 'postgres',
      url: runtimeUrl,
      entities: ENTITIES,
      synchronize: false,
    });
    await appDataSource.initialize();

    const suffix = unique();
    const [aliceRow] = (await appDataSource.query(
      `INSERT INTO "users" ("email", "name", "password_hash")
       VALUES ($1, $2, $3)
       RETURNING "id"`,
      [`alice.rls.${suffix}@test.kvit`, 'Alice RLS', 'scrypt32k:dummy:hash']
    )) as IdRow[];
    const [charlieRow] = (await appDataSource.query(
      `INSERT INTO "users" ("email", "name", "password_hash")
       VALUES ($1, $2, $3)
       RETURNING "id"`,
      [`charlie.rls.${suffix}@test.kvit`, 'Charlie RLS', 'scrypt32k:dummy:hash']
    )) as IdRow[];
    const [bobRow] = (await appDataSource.query(
      `INSERT INTO "users" ("email", "name", "password_hash")
       VALUES ($1, $2, $3)
       RETURNING "id"`,
      [`bob.rls.${suffix}@test.kvit`, 'Bob RLS', 'scrypt32k:dummy:hash']
    )) as IdRow[];
    aliceId = aliceRow.id;
    charlieId = charlieRow.id;
    bobId = bobRow.id;

    inviteToken = `rls_${randomBytes(16).toString('hex')}`;

    // Alice creates group and becomes owner.
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);

      const [groupRow] = (await manager.query(
        `INSERT INTO "groups" ("name", "description", "owner_id", "invite_token")
         VALUES ($1, $2, $3, $4)
         RETURNING "id"`,
        ['Alice Secret Group', 'Strictly isolated via Postgres RLS', aliceId, inviteToken]
      )) as IdRow[];
      aliceGroupId = groupRow.id;

      await manager.query(
        `INSERT INTO "group_members" ("group_id", "user_id", "role")
         VALUES ($1, $2, 'owner')`,
        [aliceGroupId, aliceId]
      );
    });

    // Charlie joins Alice's group as a regular non-owner member; Bob stays an outsider.
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [charlieId]);
      const joined = (await manager.query(
        `SELECT group_id, joined FROM public.kvit_join_by_invite($1)`,
        [inviteToken]
      )) as InviteJoinRow[];
      expect(joined).toEqual([{ group_id: aliceGroupId, joined: true }]);
    });

    // Alice records an expense, its share, and a settlement to fellow member Charlie.
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);

      const [expenseRow] = (await manager.query(
        `INSERT INTO "expenses" (
           "group_id", "title", "category", "amount_kopecks",
           "paid_by_user_id", "split_mode", "created_by_user_id", "expense_date"
         )
         VALUES ($1, $2, 'food', 250000, $3, 'equal', $3, '2026-12-28')
         RETURNING "id"`,
        [aliceGroupId, 'Private Dinner', aliceId]
      )) as IdRow[];
      aliceExpenseId = expenseRow.id;

      await manager.query(
        `INSERT INTO "expense_shares" ("expense_id", "user_id", "amount_kopecks")
         VALUES ($1, $2, 250000)`,
        [aliceExpenseId, aliceId]
      );

      const [settlementRow] = (await manager.query(
        `INSERT INTO "settlements" (
           "group_id", "from_user_id", "to_user_id",
           "amount_kopecks", "note", "recorded_by_user_id"
         )
         VALUES ($1, $2, $3, 50000, 'Private settlement', $2)
         RETURNING "id"`,
        [aliceGroupId, aliceId, charlieId]
      )) as IdRow[];
      aliceSettlementId = settlementRow.id;
    });
  });

  afterAll(async () => {
    try {
      if (AppDataSource.isInitialized) {
        if (aliceGroupId) {
          await AppDataSource.query(`DELETE FROM "groups" WHERE "id" = $1`, [aliceGroupId]);
        }
        const userIds = [aliceId, charlieId, bobId].filter(Boolean);
        if (userIds.length > 0) {
          await AppDataSource.query(`DELETE FROM "users" WHERE "id" = ANY($1::uuid[])`, [userIds]);
        }
      }
    } finally {
      if (AppDataSource.isInitialized) {
        await AppDataSource.destroy();
      }
      if (appDataSource?.isInitialized) {
        await appDataSource.destroy();
      }
    }
  });

  it('verifies runtime role kvit_app cannot bypass RLS and all 5 tables have ENABLE + FORCE RLS', async () => {
    const roleRows = (await appDataSource.query(
      `SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`
    )) as RoleCheckRow[];
    expect(roleRows).toHaveLength(1);
    expect(roleRows[0]).toEqual({
      current_user: 'kvit_app',
      rolsuper: false,
      rolbypassrls: false,
    });

    const tableRows = (await appDataSource.query(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND c.relname = ANY($1::text[])
       ORDER BY c.relname ASC`,
      [RLS_TABLES]
    )) as TableRlsRow[];

    expect(tableRows).toHaveLength(RLS_TABLES.length);
    for (const row of tableRows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it('allows Alice to read her own group records across all 5 tables under RLS', async () => {
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);

      const groups = (await manager.query(`SELECT * FROM "groups" WHERE "id" = $1`, [
        aliceGroupId,
      ])) as IdRow[];
      const members = (await manager.query(`SELECT * FROM "group_members" WHERE "group_id" = $1`, [
        aliceGroupId,
      ])) as IdRow[];
      const expenses = (await manager.query(`SELECT * FROM "expenses" WHERE "group_id" = $1`, [
        aliceGroupId,
      ])) as IdRow[];
      const shares = (await manager.query(
        `SELECT * FROM "expense_shares" WHERE "expense_id" = $1`,
        [aliceExpenseId]
      )) as IdRow[];
      const settlements = (await manager.query(
        `SELECT * FROM "settlements" WHERE "group_id" = $1`,
        [aliceGroupId]
      )) as IdRow[];

      expect(groups).toHaveLength(1);
      expect(members).toHaveLength(2);
      expect(expenses).toHaveLength(1);
      expect(shares).toHaveLength(1);
      expect(settlements).toHaveLength(1);
    });
  });

  it('returns 0 rows across all 5 tables when app.current_user_id is unset, malformed, or belongs to outsider Bob', async () => {
    // 1) Raw SELECT as kvit_app with NO app.current_user_id set
    for (const table of RLS_TABLES) {
      const rows = (await appDataSource.query(`SELECT * FROM "${table}"`)) as unknown[];
      expect(rows).toEqual([]);
    }

    // 2) Malformed app.current_user_id returns NULL cleanly (no 22P02 error) and 0 rows on protected tables
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', 'not-a-uuid', true)`);

      const currentUserRows = (await manager.query(
        `SELECT public.kvit_current_user_id() AS uid`
      )) as Array<{ uid: string | null }>;
      expect(currentUserRows).toEqual([{ uid: null }]);

      for (const table of RLS_TABLES) {
        const rows = (await manager.query(`SELECT * FROM "${table}"`)) as unknown[];
        expect(rows).toEqual([]);
      }
    });

    // 3) Raw SELECT as kvit_app with app.current_user_id = bobId (outsider)
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [bobId]);

      for (const table of RLS_TABLES) {
        const rows = (await manager.query(`SELECT * FROM "${table}"`)) as unknown[];
        expect(rows).toEqual([]);
      }
    });
  });

  it('rejects outsider Bob INSERT INTO expenses into Alice group with SQLSTATE 42501', async () => {
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [bobId]);
          await manager.query(
            `INSERT INTO "expenses" (
               "group_id", "title", "category", "amount_kopecks",
               "paid_by_user_id", "split_mode", "created_by_user_id", "expense_date"
             )
             VALUES ($1, 'Forged Expense', 'other', 10000, $2, 'equal', $2, '2026-12-28')`,
            [aliceGroupId, bobId]
          );
        }),
      '42501',
      /row-level security/i
    );
  });

  it('blocks regular member Charlie from mutating Alice group, expenses, expense_shares, and settlements', async () => {
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [charlieId]);

      const [updatedGroups, updatedGroupsCount] = (await manager.query(
        `UPDATE "groups" SET "name" = 'Hijacked Name' WHERE "id" = $1 RETURNING "id"`,
        [aliceGroupId]
      )) as [IdRow[], number];
      expect(updatedGroups).toEqual([]);
      expect(updatedGroupsCount).toBe(0);

      const [updatedExpenses, updatedExpensesCount] = (await manager.query(
        `UPDATE "expenses" SET "title" = 'Tampered Dinner' WHERE "id" = $1 RETURNING "id"`,
        [aliceExpenseId]
      )) as [IdRow[], number];
      expect(updatedExpenses).toEqual([]);
      expect(updatedExpensesCount).toBe(0);

      const [deletedExpenses, deletedExpensesCount] = (await manager.query(
        `DELETE FROM "expenses" WHERE "id" = $1 RETURNING "id"`,
        [aliceExpenseId]
      )) as [IdRow[], number];
      expect(deletedExpenses).toEqual([]);
      expect(deletedExpensesCount).toBe(0);

      const [deletedShares, deletedSharesCount] = (await manager.query(
        `DELETE FROM "expense_shares" WHERE "expense_id" = $1 RETURNING "id"`,
        [aliceExpenseId]
      )) as [IdRow[], number];
      expect(deletedShares).toEqual([]);
      expect(deletedSharesCount).toBe(0);

      const [deletedSettlements, deletedSettlementsCount] = (await manager.query(
        `DELETE FROM "settlements" WHERE "id" = $1 RETURNING "id"`,
        [aliceSettlementId]
      )) as [IdRow[], number];
      expect(deletedSettlements).toEqual([]);
      expect(deletedSettlementsCount).toBe(0);
    });

    // Charlie also cannot DELETE FROM groups (no DELETE grant) or UPDATE expense_shares (no UPDATE grant)
    // or INSERT a share onto Alice's expense (RLS WITH CHECK).
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [charlieId]);
          await manager.query(`DELETE FROM "groups" WHERE "id" = $1`, [aliceGroupId]);
        }),
      '42501',
      /permission denied/i
    );

    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [charlieId]);
          await manager.query(
            `UPDATE "expense_shares" SET "amount_kopecks" = 1 WHERE "expense_id" = $1`,
            [aliceExpenseId]
          );
        }),
      '42501',
      /permission denied/i
    );

    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [charlieId]);
          await manager.query(
            `INSERT INTO "expense_shares" ("expense_id", "user_id", "amount_kopecks")
             VALUES ($1, $2, 100)`,
            [aliceExpenseId, charlieId]
          );
        }),
      '42501',
      /row-level security/i
    );
  });

  it('blocks owner Alice from mutating immutable columns on groups and expenses via triggers (42501)', async () => {
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(`UPDATE "groups" SET "owner_id" = $1 WHERE "id" = $2`, [
            charlieId,
            aliceGroupId,
          ]);
        }),
      '42501',
      /Immutable columns on groups/i
    );

    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(`UPDATE "expenses" SET "group_id" = $1 WHERE "id" = $2`, [
            randomUUID(),
            aliceExpenseId,
          ]);
        }),
      '42501',
      /Immutable columns on expenses/i
    );

    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(`UPDATE "expenses" SET "created_by_user_id" = $1 WHERE "id" = $2`, [
            charlieId,
            aliceExpenseId,
          ]);
        }),
      '42501',
      /Immutable columns on expenses/i
    );
  });

  it('blocks member Alice from inserting outsider references or spoofing creator/recorder columns (RLS WITH CHECK)', async () => {
    // Expense with paid_by_user_id = outsider Bob
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(
            `INSERT INTO "expenses" (
               "group_id", "title", "category", "amount_kopecks",
               "paid_by_user_id", "split_mode", "created_by_user_id", "expense_date"
             )
             VALUES ($1, 'Outsider Payer', 'food', 10000, $2, 'equal', $3, '2026-12-28')`,
            [aliceGroupId, bobId, aliceId]
          );
        }),
      '42501',
      /row-level security/i
    );

    // Expense spoofing created_by_user_id = charlieId
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(
            `INSERT INTO "expenses" (
               "group_id", "title", "category", "amount_kopecks",
               "paid_by_user_id", "split_mode", "created_by_user_id", "expense_date"
             )
             VALUES ($1, 'Spoofed Author', 'food', 10000, $2, 'equal', $3, '2026-12-28')`,
            [aliceGroupId, aliceId, charlieId]
          );
        }),
      '42501',
      /row-level security/i
    );

    // Expense share referencing outsider Bob
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(
            `INSERT INTO "expense_shares" ("expense_id", "user_id", "amount_kopecks")
             VALUES ($1, $2, 1000)`,
            [aliceExpenseId, bobId]
          );
        }),
      '42501',
      /row-level security/i
    );

    // Settlement with to_user_id = outsider Bob
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(
            `INSERT INTO "settlements" (
               "group_id", "from_user_id", "to_user_id",
               "amount_kopecks", "note", "recorded_by_user_id"
             )
             VALUES ($1, $2, $3, 10000, 'Outsider settlement', $2)`,
            [aliceGroupId, aliceId, bobId]
          );
        }),
      '42501',
      /row-level security/i
    );

    // Settlement spoofing recorded_by_user_id = charlieId
    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(
            `INSERT INTO "settlements" (
               "group_id", "from_user_id", "to_user_id",
               "amount_kopecks", "note", "recorded_by_user_id"
             )
             VALUES ($1, $2, $3, 10000, 'Spoofed recorder', $3)`,
            [aliceGroupId, aliceId, charlieId]
          );
        }),
      '42501',
      /row-level security/i
    );
  });

  it('enforces least-privilege table grants for kvit_app (42501 permission denied)', async () => {
    await expectPgError(
      () => appDataSource.query(`UPDATE "users" SET "name" = 'Hacked' WHERE "id" = $1`, [aliceId]),
      '42501',
      /permission denied/i
    );

    await expectPgError(
      () => appDataSource.query(`DELETE FROM "users" WHERE "id" = $1`, [aliceId]),
      '42501',
      /permission denied/i
    );

    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(
            `UPDATE "group_members" SET "role" = 'owner' WHERE "group_id" = $1 AND "user_id" = $2`,
            [aliceGroupId, charlieId]
          );
        }),
      '42501',
      /permission denied/i
    );

    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(
            `DELETE FROM "group_members" WHERE "group_id" = $1 AND "user_id" = $2`,
            [aliceGroupId, charlieId]
          );
        }),
      '42501',
      /permission denied/i
    );

    await expectPgError(
      () =>
        appDataSource.transaction(async (manager) => {
          await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
          await manager.query(`UPDATE "settlements" SET "amount_kopecks" = 1 WHERE "id" = $1`, [
            aliceSettlementId,
          ]);
        }),
      '42501',
      /permission denied/i
    );
  });

  it('exposes only 3 safe columns from kvit_preview_invite and enforces session context on 1-arg kvit_join_by_invite', async () => {
    // Unauthenticated preview returns already_member=false and group_id=null.
    const previewRows = (await appDataSource.query(`SELECT * FROM public.kvit_preview_invite($1)`, [
      inviteToken,
    ])) as InvitePreviewRow[];
    expect(previewRows).toHaveLength(1);
    expect(Object.keys(previewRows[0]).sort()).toEqual([
      'already_member',
      'description',
      'group_id',
      'member_count',
      'name',
    ]);
    expect({
      name: previewRows[0].name,
      description: previewRows[0].description,
      member_count: Number(previewRows[0].member_count),
      already_member: previewRows[0].already_member,
      group_id: previewRows[0].group_id,
    }).toEqual({
      name: 'Alice Secret Group',
      description: 'Strictly isolated via Postgres RLS',
      member_count: 2,
      already_member: false,
      group_id: null,
    });

    // Outsider Bob preview also gets already_member=false and group_id=null.
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [bobId]);
      const bobPreview = (await manager.query(`SELECT * FROM public.kvit_preview_invite($1)`, [
        inviteToken,
      ])) as InvitePreviewRow[];
      expect(bobPreview).toHaveLength(1);
      expect(bobPreview[0].already_member).toBe(false);
      expect(bobPreview[0].group_id).toBeNull();
    });

    // Member Alice preview gets already_member=true and group_id=aliceGroupId.
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
      const alicePreview = (await manager.query(`SELECT * FROM public.kvit_preview_invite($1)`, [
        inviteToken,
      ])) as InvitePreviewRow[];
      expect(alicePreview).toHaveLength(1);
      expect(alicePreview[0].already_member).toBe(true);
      expect(alicePreview[0].group_id).toBe(aliceGroupId);
    });

    // Calling 1-arg kvit_join_by_invite WITHOUT app.current_user_id returns 0 rows and inserts nothing.
    const unauthenticatedJoin = (await appDataSource.query(
      `SELECT group_id, joined FROM public.kvit_join_by_invite($1)`,
      [inviteToken]
    )) as InviteJoinRow[];
    expect(unauthenticatedJoin).toEqual([]);

    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [aliceId]);
      const membersBeforeBob = (await manager.query(
        `SELECT * FROM "group_members" WHERE "group_id" = $1`,
        [aliceGroupId]
      )) as IdRow[];
      expect(membersBeforeBob).toHaveLength(2);
    });

    // Calling 1-arg kvit_join_by_invite WITH app.current_user_id = bobId enrolls Bob idempotently.
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [bobId]);

      const firstJoin = (await manager.query(
        `SELECT group_id, joined FROM public.kvit_join_by_invite($1)`,
        [inviteToken]
      )) as InviteJoinRow[];
      expect(firstJoin).toEqual([{ group_id: aliceGroupId, joined: true }]);

      const secondJoin = (await manager.query(
        `SELECT group_id, joined FROM public.kvit_join_by_invite($1)`,
        [inviteToken]
      )) as InviteJoinRow[];
      expect(secondJoin).toEqual([{ group_id: aliceGroupId, joined: false }]);
    });

    // After joining, Bob has RLS visibility to Alice's group across all 5 tables.
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [bobId]);

      const groups = (await manager.query(`SELECT * FROM "groups" WHERE "id" = $1`, [
        aliceGroupId,
      ])) as IdRow[];
      const members = (await manager.query(`SELECT * FROM "group_members" WHERE "group_id" = $1`, [
        aliceGroupId,
      ])) as IdRow[];
      const expenses = (await manager.query(`SELECT * FROM "expenses" WHERE "id" = $1`, [
        aliceExpenseId,
      ])) as IdRow[];
      const shares = (await manager.query(
        `SELECT * FROM "expense_shares" WHERE "expense_id" = $1`,
        [aliceExpenseId]
      )) as IdRow[];
      const settlements = (await manager.query(`SELECT * FROM "settlements" WHERE "id" = $1`, [
        aliceSettlementId,
      ])) as IdRow[];

      expect(groups).toHaveLength(1);
      expect(members).toHaveLength(3);
      expect(expenses).toHaveLength(1);
      expect(shares).toHaveLength(1);
      expect(settlements).toHaveLength(1);
    });
  });
});
