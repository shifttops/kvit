import type { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenRlsAndPrivileges1735460008000 implements MigrationInterface {
  name = 'HardenRlsAndPrivileges1735460008000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_current_user_id()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
        SELECT CASE
          WHEN current_setting('app.current_user_id', true) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN current_setting('app.current_user_id', true)::uuid
          ELSE NULL
        END;
      $$
    `);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_current_user_id() FROM PUBLIC`);
    await queryRunner.query(`GRANT EXECUTE ON FUNCTION public.kvit_current_user_id() TO kvit_app`);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_user_in_group(p_group_id uuid, p_user_id uuid)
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
            AND gm.user_id = p_user_id
        );
      $$
    `);
    await queryRunner.query(
      `REVOKE ALL ON FUNCTION public.kvit_user_in_group(uuid, uuid) FROM PUBLIC`
    );
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_user_in_group(uuid, uuid) TO kvit_app`
    );

    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_preview_invite(text)`);
    await queryRunner.query(`
      CREATE FUNCTION public.kvit_preview_invite(p_token text)
      RETURNS TABLE (
        name varchar,
        description text,
        member_count integer
      )
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
        SELECT
          g.name::varchar AS name,
          g.description::text AS description,
          (
            SELECT COUNT(*)::integer
            FROM public.group_members gm
            WHERE gm.group_id = g.id
          ) AS member_count
        FROM public.groups g
        WHERE g.invite_token = p_token;
      $$
    `);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_preview_invite(text) FROM PUBLIC`);
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_preview_invite(text) TO kvit_app`
    );

    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_join_by_invite(text, uuid)`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_join_by_invite(p_token text)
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
        v_user_id uuid;
        v_group_id uuid;
        v_inserted integer;
      BEGIN
        v_user_id := public.kvit_current_user_id();
        IF p_token IS NULL OR v_user_id IS NULL THEN
          RETURN;
        END IF;

        SELECT g.id INTO v_group_id
        FROM public.groups g
        WHERE g.invite_token = p_token
        FOR SHARE;

        IF v_group_id IS NULL THEN
          RETURN;
        END IF;

        INSERT INTO public.group_members ("group_id", "user_id", "role")
        VALUES (v_group_id, v_user_id, 'member')
        ON CONFLICT ON CONSTRAINT "uq_group_members_group_user" DO NOTHING;

        GET DIAGNOSTICS v_inserted = ROW_COUNT;

        RETURN QUERY SELECT v_group_id, (v_inserted > 0);
      END;
      $$
    `);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_join_by_invite(text) FROM PUBLIC`);
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_join_by_invite(text) TO kvit_app`
    );

    await queryRunner.query(`DROP POLICY IF EXISTS "groups_update_policy" ON "groups"`);
    await queryRunner.query(`
      CREATE POLICY "groups_update_policy" ON "groups"
        FOR UPDATE
        USING (public.kvit_is_group_owner("id"))
        WITH CHECK (
          public.kvit_is_group_owner("id")
          AND "owner_id" = public.kvit_current_user_id()
        )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS "groups_delete_policy" ON "groups"`);
    await queryRunner.query(`
      CREATE POLICY "groups_delete_policy" ON "groups"
        FOR DELETE
        USING (public.kvit_is_group_owner("id"))
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS "expenses_member_policy" ON "expenses"`);
    await queryRunner.query(`
      CREATE POLICY "expenses_select_policy" ON "expenses"
        FOR SELECT
        USING (public.kvit_is_group_member("group_id"))
    `);
    await queryRunner.query(`
      CREATE POLICY "expenses_insert_policy" ON "expenses"
        FOR INSERT
        WITH CHECK (
          public.kvit_is_group_member("group_id")
          AND "created_by_user_id" = public.kvit_current_user_id()
          AND public.kvit_user_in_group("group_id", "paid_by_user_id")
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "expenses_update_policy" ON "expenses"
        FOR UPDATE
        USING (
          public.kvit_is_group_member("group_id")
          AND (
            public.kvit_is_group_owner("group_id")
            OR "created_by_user_id" = public.kvit_current_user_id()
          )
        )
        WITH CHECK (
          public.kvit_is_group_member("group_id")
          AND (
            public.kvit_is_group_owner("group_id")
            OR "created_by_user_id" = public.kvit_current_user_id()
          )
          AND public.kvit_user_in_group("group_id", "paid_by_user_id")
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "expenses_delete_policy" ON "expenses"
        FOR DELETE
        USING (
          public.kvit_is_group_member("group_id")
          AND (
            public.kvit_is_group_owner("group_id")
            OR "created_by_user_id" = public.kvit_current_user_id()
          )
        )
    `);

    await queryRunner.query(
      `DROP POLICY IF EXISTS "expense_shares_member_policy" ON "expense_shares"`
    );
    await queryRunner.query(`
      CREATE POLICY "expense_shares_select_policy" ON "expense_shares"
        FOR SELECT
        USING (
          EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e."id" = "expense_id"
              AND public.kvit_is_group_member(e."group_id")
          )
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "expense_shares_insert_policy" ON "expense_shares"
        FOR INSERT
        WITH CHECK (
          EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e."id" = "expense_id"
              AND public.kvit_is_group_member(e."group_id")
              AND (
                public.kvit_is_group_owner(e."group_id")
                OR e."created_by_user_id" = public.kvit_current_user_id()
              )
              AND public.kvit_user_in_group(e."group_id", "expense_shares"."user_id")
          )
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "expense_shares_update_policy" ON "expense_shares"
        FOR UPDATE
        USING (
          EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e."id" = "expense_id"
              AND public.kvit_is_group_member(e."group_id")
              AND (
                public.kvit_is_group_owner(e."group_id")
                OR e."created_by_user_id" = public.kvit_current_user_id()
              )
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e."id" = "expense_id"
              AND public.kvit_is_group_member(e."group_id")
              AND (
                public.kvit_is_group_owner(e."group_id")
                OR e."created_by_user_id" = public.kvit_current_user_id()
              )
              AND public.kvit_user_in_group(e."group_id", "expense_shares"."user_id")
          )
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "expense_shares_delete_policy" ON "expense_shares"
        FOR DELETE
        USING (
          EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e."id" = "expense_id"
              AND public.kvit_is_group_member(e."group_id")
              AND (
                public.kvit_is_group_owner(e."group_id")
                OR e."created_by_user_id" = public.kvit_current_user_id()
              )
          )
        )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS "settlements_member_policy" ON "settlements"`);
    await queryRunner.query(`
      CREATE POLICY "settlements_select_policy" ON "settlements"
        FOR SELECT
        USING (public.kvit_is_group_member("group_id"))
    `);
    await queryRunner.query(`
      CREATE POLICY "settlements_insert_policy" ON "settlements"
        FOR INSERT
        WITH CHECK (
          public.kvit_is_group_member("group_id")
          AND "recorded_by_user_id" = public.kvit_current_user_id()
          AND public.kvit_user_in_group("group_id", "from_user_id")
          AND public.kvit_user_in_group("group_id", "to_user_id")
        )
    `);
    await queryRunner.query(`
      CREATE POLICY "settlements_delete_policy" ON "settlements"
        FOR DELETE
        USING (
          public.kvit_is_group_member("group_id")
          AND (
            public.kvit_is_group_owner("group_id")
            OR "recorded_by_user_id" = public.kvit_current_user_id()
          )
        )
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_guard_groups_immutable()
      RETURNS trigger
      LANGUAGE plpgsql
      SET search_path = public, pg_temp
      AS $$
      BEGIN
        IF NEW."id" IS DISTINCT FROM OLD."id"
          OR NEW."owner_id" IS DISTINCT FROM OLD."owner_id"
          OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
        THEN
          RAISE EXCEPTION 'Immutable columns on groups cannot be modified'
            USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "trg_groups_immutable_columns" ON "groups"`);
    await queryRunner.query(`
      CREATE TRIGGER "trg_groups_immutable_columns"
        BEFORE UPDATE ON "groups"
        FOR EACH ROW
        EXECUTE FUNCTION public.kvit_guard_groups_immutable()
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_guard_expenses_immutable()
      RETURNS trigger
      LANGUAGE plpgsql
      SET search_path = public, pg_temp
      AS $$
      BEGIN
        IF NEW."id" IS DISTINCT FROM OLD."id"
          OR NEW."group_id" IS DISTINCT FROM OLD."group_id"
          OR NEW."created_by_user_id" IS DISTINCT FROM OLD."created_by_user_id"
          OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
        THEN
          RAISE EXCEPTION 'Immutable columns on expenses cannot be modified'
            USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_expenses_immutable_columns" ON "expenses"`
    );
    await queryRunner.query(`
      CREATE TRIGGER "trg_expenses_immutable_columns"
        BEFORE UPDATE ON "expenses"
        FOR EACH ROW
        EXECUTE FUNCTION public.kvit_guard_expenses_immutable()
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.kvit_guard_expense_shares_immutable()
      RETURNS trigger
      LANGUAGE plpgsql
      SET search_path = public, pg_temp
      AS $$
      BEGIN
        IF NEW."id" IS DISTINCT FROM OLD."id"
          OR NEW."expense_id" IS DISTINCT FROM OLD."expense_id"
        THEN
          RAISE EXCEPTION 'Immutable columns on expense_shares cannot be modified'
            USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_expense_shares_immutable_columns" ON "expense_shares"`
    );
    await queryRunner.query(`
      CREATE TRIGGER "trg_expense_shares_immutable_columns"
        BEFORE UPDATE ON "expense_shares"
        FOR EACH ROW
        EXECUTE FUNCTION public.kvit_guard_expense_shares_immutable()
    `);

    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_users_email_lower" ON "public"."users" (LOWER("email"))`
    );

    await queryRunner.query(`
      REVOKE ALL ON TABLE
        public.users,
        public.groups,
        public.group_members,
        public.expenses,
        public.expense_shares,
        public.settlements
      FROM kvit_app
    `);
    await queryRunner.query(`GRANT SELECT, INSERT ON TABLE public.users TO kvit_app`);
    await queryRunner.query(`GRANT SELECT, INSERT, UPDATE ON TABLE public.groups TO kvit_app`);
    await queryRunner.query(`GRANT SELECT, INSERT ON TABLE public.group_members TO kvit_app`);
    await queryRunner.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.expenses TO kvit_app`
    );
    await queryRunner.query(
      `GRANT SELECT, INSERT, DELETE ON TABLE public.expense_shares TO kvit_app`
    );
    await queryRunner.query(`GRANT SELECT, INSERT, DELETE ON TABLE public.settlements TO kvit_app`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
        public.users,
        public.groups,
        public.group_members,
        public.expenses,
        public.expense_shares,
        public.settlements
      TO kvit_app
    `);

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uq_users_email_lower"`);

    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_expense_shares_immutable_columns" ON "expense_shares"`
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_guard_expense_shares_immutable()`);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_expenses_immutable_columns" ON "expenses"`
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_guard_expenses_immutable()`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "trg_groups_immutable_columns" ON "groups"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_guard_groups_immutable()`);

    await queryRunner.query(`DROP POLICY IF EXISTS "settlements_delete_policy" ON "settlements"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "settlements_insert_policy" ON "settlements"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "settlements_select_policy" ON "settlements"`);
    await queryRunner.query(`
      CREATE POLICY "settlements_member_policy" ON "settlements"
        FOR ALL
        USING (public.kvit_is_group_member("group_id"))
        WITH CHECK (public.kvit_is_group_member("group_id"))
    `);

    await queryRunner.query(
      `DROP POLICY IF EXISTS "expense_shares_delete_policy" ON "expense_shares"`
    );
    await queryRunner.query(
      `DROP POLICY IF EXISTS "expense_shares_update_policy" ON "expense_shares"`
    );
    await queryRunner.query(
      `DROP POLICY IF EXISTS "expense_shares_insert_policy" ON "expense_shares"`
    );
    await queryRunner.query(
      `DROP POLICY IF EXISTS "expense_shares_select_policy" ON "expense_shares"`
    );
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

    await queryRunner.query(`DROP POLICY IF EXISTS "expenses_delete_policy" ON "expenses"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "expenses_update_policy" ON "expenses"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "expenses_insert_policy" ON "expenses"`);
    await queryRunner.query(`DROP POLICY IF EXISTS "expenses_select_policy" ON "expenses"`);
    await queryRunner.query(`
      CREATE POLICY "expenses_member_policy" ON "expenses"
        FOR ALL
        USING (public.kvit_is_group_member("group_id"))
        WITH CHECK (public.kvit_is_group_member("group_id"))
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS "groups_delete_policy" ON "groups"`);
    await queryRunner.query(`
      CREATE POLICY "groups_delete_policy" ON "groups"
        FOR DELETE
        USING (public.kvit_is_group_member("id"))
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS "groups_update_policy" ON "groups"`);
    await queryRunner.query(`
      CREATE POLICY "groups_update_policy" ON "groups"
        FOR UPDATE
        USING (public.kvit_is_group_member("id"))
        WITH CHECK (public.kvit_is_group_member("id"))
    `);

    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_join_by_invite(text)`);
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
    await queryRunner.query(
      `REVOKE ALL ON FUNCTION public.kvit_join_by_invite(text, uuid) FROM PUBLIC`
    );
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_join_by_invite(text, uuid) TO kvit_app`
    );

    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_preview_invite(text)`);
    await queryRunner.query(`
      CREATE FUNCTION public.kvit_preview_invite(p_token text)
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
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_preview_invite(text) FROM PUBLIC`);
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_preview_invite(text) TO kvit_app`
    );

    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_user_in_group(uuid, uuid)`);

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
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_current_user_id() FROM PUBLIC`);
    await queryRunner.query(`GRANT EXECUTE ON FUNCTION public.kvit_current_user_id() TO kvit_app`);
  }
}
