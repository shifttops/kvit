import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitSchema1735460000000 implements MigrationInterface {
  name = 'InitSchema1735460000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" varchar(120) NOT NULL,
        "name" varchar(80) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_users" PRIMARY KEY ("id"),
        CONSTRAINT "uq_users_email" UNIQUE ("email")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "sessions" (
        "token_hash" varchar(64) NOT NULL,
        "user_id" uuid NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_sessions" PRIMARY KEY ("token_hash"),
        CONSTRAINT "fk_sessions_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "idx_sessions_user_id" ON "sessions" ("user_id")`);
    await queryRunner.query(`CREATE INDEX "idx_sessions_expires_at" ON "sessions" ("expires_at")`);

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
        CONSTRAINT "chk_expenses_split_mode" CHECK ("split_mode" IN ('equal', 'manual')),
        CONSTRAINT "fk_expenses_group" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_expenses_paid_by" FOREIGN KEY ("paid_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_expenses_created_by" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_expenses_group_created" ON "expenses" ("group_id", "created_at" DESC)`
    );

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
    await queryRunner.query(
      `CREATE INDEX "idx_expense_shares_expense_id" ON "expense_shares" ("expense_id")`
    );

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
      `CREATE INDEX "idx_settlements_group_created" ON "settlements" ("group_id", "created_at" DESC)`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "settlements"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "expense_shares"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "expenses"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "group_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "groups"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sessions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
  }
}
