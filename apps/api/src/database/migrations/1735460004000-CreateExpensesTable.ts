import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateExpensesTable1735460004000 implements MigrationInterface {
  name = 'CreateExpensesTable1735460004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "expenses" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "group_id" uuid NOT NULL,
        "title" varchar(120) NOT NULL,
        "category" varchar(32) NOT NULL,
        "amount_kopecks" integer NOT NULL,
        "paid_by_user_id" uuid NOT NULL,
        "split_mode" varchar(16) NOT NULL,
        "created_by_user_id" uuid NOT NULL,
        "expense_date" date NOT NULL DEFAULT CURRENT_DATE,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_expenses" PRIMARY KEY ("id"),
        CONSTRAINT "chk_expenses_amount_positive" CHECK ("amount_kopecks" > 0),
        CONSTRAINT "chk_expenses_category" CHECK ("category" IN ('food', 'transport', 'tickets', 'lodging', 'entertainment', 'other')),
        CONSTRAINT "chk_expenses_split_mode" CHECK ("split_mode" IN ('equal', 'manual')),
        CONSTRAINT "fk_expenses_group" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_expenses_paid_by" FOREIGN KEY ("paid_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_expenses_created_by" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_expenses_group_created_id" ON "expenses" ("group_id", "created_at" DESC, "id" DESC)`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_expenses_group_created_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "expenses"`);
  }
}
