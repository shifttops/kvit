import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSettlementsTable1735460006000 implements MigrationInterface {
  name = 'CreateSettlementsTable1735460006000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "settlements" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "group_id" uuid NOT NULL,
        "from_user_id" uuid NOT NULL,
        "to_user_id" uuid NOT NULL,
        "amount_kopecks" integer NOT NULL,
        "note" varchar(200),
        "recorded_by_user_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_settlements" PRIMARY KEY ("id"),
        CONSTRAINT "chk_settlements_amount_positive" CHECK ("amount_kopecks" > 0),
        CONSTRAINT "chk_settlements_distinct_users" CHECK ("from_user_id" <> "to_user_id"),
        CONSTRAINT "fk_settlements_group" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_settlements_from_user" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_settlements_to_user" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_settlements_recorded_by" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_settlements_group_created_id" ON "settlements" ("group_id", "created_at" DESC, "id" DESC)`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_settlements_group_created_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "settlements"`);
  }
}
