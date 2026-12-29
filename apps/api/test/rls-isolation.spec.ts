import { randomBytes } from 'node:crypto';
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
  group_id: string;
  name: string;
  description: string | null;
  member_count: number | string;
}

interface InviteJoinRow {
  group_id: string;
  joined: boolean;
}

describe('PostgreSQL Row-Level Security (RLS) Isolation', () => {
  let appDataSource: DataSource;
  let aliceId: string;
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
      [`alice.rls.${suffix}@test.kvit`, 'Alice RLS', 'scrypt:dummyhash']
    )) as IdRow[];
    const [bobRow] = (await appDataSource.query(
      `INSERT INTO "users" ("email", "name", "password_hash")
       VALUES ($1, $2, $3)
       RETURNING "id"`,
      [`bob.rls.${suffix}@test.kvit`, 'Bob RLS', 'scrypt:dummyhash']
    )) as IdRow[];
    aliceId = aliceRow.id;
    bobId = bobRow.id;

    inviteToken = `rls_${randomBytes(16).toString('hex')}`;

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
        [aliceGroupId, aliceId, bobId]
      )) as IdRow[];
      aliceSettlementId = settlementRow.id;
    });
  });

  afterAll(async () => {
    if (AppDataSource.isInitialized) {
      if (aliceGroupId) {
        await AppDataSource.query(`DELETE FROM "groups" WHERE "id" = $1`, [aliceGroupId]);
      }
      const userIds = [aliceId, bobId].filter(Boolean);
      if (userIds.length > 0) {
        await AppDataSource.query(`DELETE FROM "users" WHERE "id" = ANY($1::uuid[])`, [userIds]);
      }
      await AppDataSource.destroy();
    }
    if (appDataSource?.isInitialized) {
      await appDataSource.destroy();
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
      expect(members).toHaveLength(1);
      expect(expenses).toHaveLength(1);
      expect(shares).toHaveLength(1);
      expect(settlements).toHaveLength(1);
    });
  });

  it('returns 0 rows across all 5 tables for Bob (non-member) and when app.current_user_id is unset', async () => {
    // 1) Raw SELECT as kvit_app with NO app.current_user_id set
    for (const table of RLS_TABLES) {
      const rows = (await appDataSource.query(`SELECT * FROM "${table}"`)) as unknown[];
      expect(rows).toEqual([]);
    }

    // 2) Raw SELECT as kvit_app with app.current_user_id = bobId
    await appDataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [bobId]);

      for (const table of RLS_TABLES) {
        const rows = (await manager.query(`SELECT * FROM "${table}"`)) as unknown[];
        expect(rows).toEqual([]);
      }
    });
  });

  it('rejects kvit_app INSERT INTO expenses into Alice group while app.current_user_id = bobId', async () => {
    let caughtError: { code?: string; message?: string } | null = null;

    try {
      await appDataSource.transaction(async (manager) => {
        await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [bobId]);
        await manager.query(
          `INSERT INTO "expenses" (
             "group_id", "title", "category", "amount_kopecks",
             "paid_by_user_id", "split_mode", "created_by_user_id", "expense_date"
           )
           VALUES ($1, 'Forged Expense', 'other', 10000, $2, 'equal', $2, '2026-12-28')`,
          [aliceGroupId, bobId]
        );
      });
    } catch (err) {
      caughtError = err as { code?: string; message?: string };
    }

    expect(caughtError).not.toBeNull();
    expect(caughtError?.code).toBe('42501');
    expect(caughtError?.message).toMatch(/row-level security/i);
  });

  it('exposes only 4 safe columns from kvit_preview_invite and grants Bob RLS visibility after kvit_join_by_invite', async () => {
    const previewRows = (await appDataSource.query(`SELECT * FROM public.kvit_preview_invite($1)`, [
      inviteToken,
    ])) as InvitePreviewRow[];
    expect(previewRows).toHaveLength(1);
    expect(Object.keys(previewRows[0]).sort()).toEqual([
      'description',
      'group_id',
      'member_count',
      'name',
    ]);
    expect({
      group_id: previewRows[0].group_id,
      name: previewRows[0].name,
      description: previewRows[0].description,
      member_count: Number(previewRows[0].member_count),
    }).toEqual({
      group_id: aliceGroupId,
      name: 'Alice Secret Group',
      description: 'Strictly isolated via Postgres RLS',
      member_count: 1,
    });

    const firstJoin = (await appDataSource.query(
      `SELECT group_id, joined FROM public.kvit_join_by_invite($1, $2)`,
      [inviteToken, bobId]
    )) as InviteJoinRow[];
    expect(firstJoin).toEqual([{ group_id: aliceGroupId, joined: true }]);

    const secondJoin = (await appDataSource.query(
      `SELECT group_id, joined FROM public.kvit_join_by_invite($1, $2)`,
      [inviteToken, bobId]
    )) as InviteJoinRow[];
    expect(secondJoin).toEqual([{ group_id: aliceGroupId, joined: false }]);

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
      expect(members).toHaveLength(2);
      expect(expenses).toHaveLength(1);
      expect(shares).toHaveLength(1);
      expect(settlements).toHaveLength(1);
    });
  });
});
