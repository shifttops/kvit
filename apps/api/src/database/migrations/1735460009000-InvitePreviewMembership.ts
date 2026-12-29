import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InvitePreviewMembership1735460009000 implements MigrationInterface {
  name = 'InvitePreviewMembership1735460009000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS public.kvit_preview_invite(text)`);
    await queryRunner.query(`
      CREATE FUNCTION public.kvit_preview_invite(p_token text)
      RETURNS TABLE (
        name varchar,
        description text,
        member_count integer,
        already_member boolean,
        group_id uuid
      )
      LANGUAGE plpgsql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
      DECLARE
        v_user_id uuid := public.kvit_current_user_id();
      BEGIN
        RETURN QUERY
        SELECT
          g."name"::varchar,
          g."description"::text,
          (
            SELECT COUNT(*)::integer
            FROM public."group_members" gm
            WHERE gm."group_id" = g."id"
          ) AS member_count,
          (
            v_user_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public."group_members" gm_self
              WHERE gm_self."group_id" = g."id"
                AND gm_self."user_id" = v_user_id
            )
          ) AS already_member,
          CASE
            WHEN v_user_id IS NOT NULL
              AND EXISTS (
                SELECT 1
                FROM public."group_members" gm_self
                WHERE gm_self."group_id" = g."id"
                  AND gm_self."user_id" = v_user_id
              )
            THEN g."id"
            ELSE NULL::uuid
          END AS group_id
        FROM public."groups" g
        WHERE g."invite_token" = p_token;
      END;
      $$
    `);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_preview_invite(text) FROM PUBLIC`);
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_preview_invite(text) TO kvit_app`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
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
          g."name"::varchar,
          g."description"::text,
          (
            SELECT COUNT(*)::integer
            FROM public."group_members" gm
            WHERE gm."group_id" = g."id"
          ) AS member_count
        FROM public."groups" g
        WHERE g."invite_token" = p_token
      $$
    `);
    await queryRunner.query(`REVOKE ALL ON FUNCTION public.kvit_preview_invite(text) FROM PUBLIC`);
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION public.kvit_preview_invite(text) TO kvit_app`
    );
  }
}
