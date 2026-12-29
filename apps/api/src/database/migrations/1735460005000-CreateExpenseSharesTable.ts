import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateExpenseSharesTable1735460005000 implements MigrationInterface {
  name = 'CreateExpenseSharesTable1735460005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "expense_shares" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "expense_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "amount_kopecks" integer NOT NULL,
        CONSTRAINT "pk_expense_shares" PRIMARY KEY ("id"),
        CONSTRAINT "uq_expense_shares_expense_user" UNIQUE ("expense_id", "user_id"),
        CONSTRAINT "chk_expense_shares_non_negative" CHECK ("amount_kopecks" >= 0),
        CONSTRAINT "fk_expense_shares_expense" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_expense_shares_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "expense_shares"`);
  }
}
