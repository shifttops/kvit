import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EnableGroupRls1735460007000 implements MigrationInterface {
  name = 'EnableGroupRls1735460007000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const appPassword = process.env.DB_APP_PASSWORD || 'kvit_app_local_dev';
    const escapedPassword = appPassword.replace(/'/g, "''");
    let tag = 'kvit_rls_role';
    while (escapedPassword.includes(`$${tag}$`)) {
      tag += '_';
    }
    const dq = `$${tag}$`;

    await queryRunner.query(`
      DO ${dq}
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kvit_app') THEN
          CREATE ROLE kvit_app
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN NOBYPASSRLS
            PASSWORD '${escapedPassword}';
        ELSE
          ALTER ROLE kvit_app WITH
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN NOBYPASSRLS
            PASSWORD '${escapedPassword}';
        END IF;
      END
      ${dq};
    `);

    await queryRunner.query(`GRANT USAGE ON SCHEMA public TO kvit_app`);
    await queryRunner.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
        "users",
        "groups",
        "group_members",
        "expenses",
        "expense_shares",
        "settlements"
      TO kvit_app
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_current_user_id()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
        SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
      $$
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_is_group_member(p_group_id uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
        SELECT EXISTS (
          SELECT 1
          FROM public.group_members gm
          WHERE gm.group_id = p_group_id
            AND gm.user_id = public.kvit_current_user_id()
        );
      $$
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_is_group_owner(p_group_id uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
        SELECT EXISTS (
          SELECT 1
          FROM public.group_members gm
          WHERE gm.group_id = p_group_id
            AND gm.user_id = public.kvit_current_user_id()
            AND gm.role = 'owner'
        );
      $$
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_preview_invite(p_token text)
      RETURNS TABLE (
        group_id uuid,
        name varchar,
        description varchar,
        member_count integer
      )
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
        SELECT
          g.id AS group_id,
          g.name::varchar AS name,
          g.description::varchar AS description,
          (
            SELECT COUNT(*)::integer
            FROM public.group_members gm
            WHERE gm.group_id = g.id
          ) AS member_count
        FROM public.groups g
        WHERE g.invite_token = p_token;
      $$
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_join_by_invite(p_token text, p_user_id uuid)
      RETURNS TABLE (
        group_id uuid,
        joined boolean
      )
      LANGUAGE plpgsql
      VOLATILE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
      DECLARE
        v_group_id uuid;
        v_inserted integer;
      BEGIN
        IF p_token IS NULL OR p_user_id IS NULL THEN
          RETURN;
        END IF;

        SELECT g.id INTO v_group_id
        FROM public.groups g
        WHERE g.invite_token = p_token;

        IF v_group_id IS NULL THEN
          RETURN;
        END IF;

        INSERT INTO public.group_members ("group_id", "user_id", "role")
        VALUES (v_group_id, p_user_id, 'member')
        ON CONFLICT ON CONSTRAINT "uq_group_members_group_user" DO NOTHING;

        GET DIAGNOSTICS v_inserted = ROW_COUNT;

        RETURN QUERY SELECT v_group_id, (v_inserted > 0);
      END;
      $$
    `);

    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_current_user_id() FROM PUBLIC`);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_is_group_member(uuid) FROM PUBLIC`);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_is_group_owner(uuid) FROM PUBLIC`);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_preview_invite(text) FROM PUBLIC`);
    await queryRunner.query(
      `REVOKE ALL ON FUNCTION public.kvit_join_by_invite(text, uuid) FROM PUBLIC`
    );

    await queryRunner.query(`GRANT EXECUTE ON FUNCTION public.kvit_current_user_id() TO kvit_app`);
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_is_group_member(uuid) TO kvit_app`
    );
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_is_group_owner(uuid) TO kvit_app`
    );
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_preview_invite(text) TO kvit_app`
    );
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_join_by_invite(text, uuid) TO kvit_app`
    );

    for (const table of ['groups', 'group_members', 'expenses', 'expense_shares', 'settlements']) {
      await queryRunner.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
    }

    await queryRunner.query(`
      CREATE POLICY "groups_select_policy" ON "groups"
        FOR SELECT
        USING (
          public.kvit_is_group_member("id")
          OR "owner_id" = public.kvit_current_user_id()
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "groups_insert_policy" ON "groups"
        FOR INSERT
        WITH CHECK ("owner_id" = public.kvit_current_user_id())
    `);
    await queryRunner.query(`
      CREATE POLICY "groups_update_policy" ON "groups"
        FOR UPDATE
        USING (public.kvit_is_group_member("id"))
        WITH CHECK (public.kvit_is_group_member("id"))
    `);
    await queryRunner.query(`
      CREATE POLICY "groups_delete_policy" ON "groups"
        FOR DELETE
        USING (public.kvit_is_group_member("id"))
    `);

    await queryRunner.query(`
      CREATE POLICY "group_members_select_policy" ON "group_members"
        FOR SELECT
        USING (
          public.kvit_is_group_member("group_id")
          OR "user_id" = public.kvit_current_user_id()
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "group_members_insert_policy" ON "group_members"
        FOR INSERT
        WITH CHECK (
          "user_id" = public.kvit_current_user_id()
          AND EXISTS (
            SELECT 1
            FROM public.groups g
            WHERE g.id = "group_id"
              AND g.owner_id = public.kvit_current_user_id()
          )
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "group_members_update_policy" ON "group_members"
        FOR UPDATE
        USING (public.kvit_is_group_owner("group_id"))
        WITH CHECK (public.kvit_is_group_owner("group_id"))
    `);
    await queryRunner.query(`
      CREATE POLICY "group_members_delete_policy" ON "group_members"
        FOR DELETE
        USING (public.kvit_is_group_owner("group_id"))
    `);

    await queryRunner.query(`
      CREATE POLICY "expenses_member_policy" ON "expenses"
        FOR ALL
        USING (public.kvit_is_group_member("group_id"))
        WITH CHECK (public.kvit_is_group_member("group_id"))
    `);

    await queryRunner.query(`
      CREATE POLICY "expense_shares_member_policy" ON "expense_shares"
        FOR ALL
        USING (
          EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e.id = "expense_id"
              AND public.kvit_is_group_member(e.group_id)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e.id = "expense_id"
              AND public.kvit_is_group_member(e.group_id)
          )
        )
    `);

    await queryRunner.query(`
      CREATE POLICY "settlements_member_policy" ON "settlements"
        FOR ALL
        USING (public.kvit_is_group_member("group_id"))
        WITH CHECK (public.kvit_is_group_member("group_id"))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS "settlements_member_policy" ON "settlements"`);
    await queryRunner.query(
      `DROP POLICY IF EXISTS "expense_shares_member_policy" ON "expense_shares"`
    );
    await queryRunner.query(`DROP POLICY IF EXISTS "expenses_member_policy" ON "expenses"`);
    await queryRunner.query(
      `DROP POLICY IF EXISTS "group_members_delete_policy" ON "group_members"`
    );
    await queryRunner.query(
      `DROP POLICY IF EXISTS "group_members_update_policy" ON "group_members"`
    );
    await queryRunner.query(
      `DROP POLICY IF EXISTS "group_members_insert_policy" ON "group_members"`
    );
    await queryRunner.query(
      `DROP POLICY IF EXISTS "group_members_select_policy" ON "group_members"`
    );
    await queryRunner.query(`DROP POLICY IF EXISTS "groups_delete_policy" ON "groups"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "groups_update_policy" ON "groups"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "groups_insert_policy" ON "groups"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "groups_select_policy" ON "groups"`);

    for (const table of ['settlements', 'expense_shares', 'expenses', 'group_members', 'groups']) {
      await queryRunner.query(`ALTER TABLE "${table}" NO FORCE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE "${table}" DISABLE ROW LEVEL SECURITY`);
    }

    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_join_by_invite(text, uuid)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_preview_invite(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_is_group_owner(uuid)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_is_group_member(uuid)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_current_user_id()`);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kvit_app') THEN
          REVOKE ALL PRIVILEGES ON TABLE
            "users",
            "groups",
            "group_members",
            "expenses",
            "expense_shares",
            "settlements"
          FROM kvit_app;
          REVOKE USAGE ON SCHEMA public FROM kvit_app;
        END IF;
      END
      $$;
    `);
  }
}
