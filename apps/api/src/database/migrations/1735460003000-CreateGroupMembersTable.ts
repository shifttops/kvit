import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGroupMembersTable1735460003000 implements MigrationInterface {
  name = 'CreateGroupMembersTable1735460003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "group_members" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "group_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "role" varchar(16) NOT NULL DEFAULT 'member',
        "joined_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_group_members" PRIMARY KEY ("id"),
        CONSTRAINT "uq_group_members_group_user" UNIQUE ("group_id", "user_id"),
        CONSTRAINT "chk_group_members_role" CHECK ("role" IN ('owner', 'member')),
        CONSTRAINT "fk_group_members_group" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_group_members_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_group_members_user_id" ON "group_members" ("user_id")`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_group_members_user_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "group_members"`);
  }
}
