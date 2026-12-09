import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20260101000000 extends Migration {
  async up(): Promise<void> {
    this.addSql(`
      CREATE TABLE IF NOT EXISTS "iran_commerce_setting" (
        "id" text NOT NULL,
        "namespace" text NOT NULL,
        "config" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz NULL,
        CONSTRAINT "iran_commerce_setting_pkey" PRIMARY KEY ("id")
      );
    `)

    this.addSql(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_iran_commerce_setting_namespace_unique"
        ON "iran_commerce_setting" ("namespace") WHERE deleted_at IS NULL;
    `)

    this.addSql(`
      CREATE INDEX IF NOT EXISTS "IDX_iran_commerce_setting_deleted_at"
        ON "iran_commerce_setting" ("deleted_at") WHERE deleted_at IS NULL;
    `)
  }

  async down(): Promise<void> {
    this.addSql(`
      DROP TABLE IF EXISTS "iran_commerce_setting" CASCADE;
    `)
  }
}