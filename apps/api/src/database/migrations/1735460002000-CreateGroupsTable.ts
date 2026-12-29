import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGroupsTable1735460002000 implements MigrationInterface {
  name = 'CreateGroupsTable1735460002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "groups" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(80) NOT NULL,
        "description" varchar(240),
        "owner_id" uuid NOT NULL,
        "invite_token" varchar(64) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_groups" PRIMARY KEY ("id"),
        CONSTRAINT "uq_groups_invite_token" UNIQUE ("invite_token"),
        CONSTRAINT "fk_groups_owner" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "groups"`);
  }
}
