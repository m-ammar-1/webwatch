import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Initial database schema for WebWatch:
 * - users
 * - monitored_targets
 * - monitoring_checks
 * - incidents
 * Includes enums, foreign keys with ON DELETE CASCADE, unique constraints, and indexes.
 */
export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Enum types
    await queryRunner.query(`
      CREATE TYPE "monitoring_checks_status_enum" AS ENUM ('UP', 'DOWN')
    `);

    await queryRunner.query(`
      CREATE TYPE "incidents_status_enum" AS ENUM ('ONGOING', 'RESOLVED')
    `);

    // 2. USERS table
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" character varying(120) NOT NULL,
        "email" character varying(255) NOT NULL,
        "password" character varying(255) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email")
      )
    `);

    // 3. MONITORED_TARGETS table
    await queryRunner.query(`
      CREATE TABLE "monitored_targets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" character varying(150) NOT NULL,
        "url" text NOT NULL,
        "description" text,
        "user_id" uuid NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "is_public" boolean NOT NULL DEFAULT false,
        "public_slug" character varying(120),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_monitored_targets_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_monitored_targets_public_slug" UNIQUE ("public_slug"),
        CONSTRAINT "UQ_targets_user_url" UNIQUE ("user_id", "url"),
        CONSTRAINT "FK_monitored_targets_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_targets_user_id" ON "monitored_targets" ("user_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_targets_is_active" ON "monitored_targets" ("is_active")
    `);

    // 4. MONITORING_CHECKS table
    await queryRunner.query(`
      CREATE TABLE "monitoring_checks" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "target_id" uuid NOT NULL,
        "status" "monitoring_checks_status_enum" NOT NULL,
        "response_time" integer,
        "http_status_code" integer,
        "error_message" text,
        "checked_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_monitoring_checks_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_monitoring_checks_target_id"
          FOREIGN KEY ("target_id") REFERENCES "monitored_targets"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_checks_target_checked_at"
      ON "monitoring_checks" ("target_id", "checked_at" DESC)
    `);

    // 5. INCIDENTS table
    await queryRunner.query(`
      CREATE TABLE "incidents" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "target_id" uuid NOT NULL,
        "started_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "resolved_at" TIMESTAMP WITH TIME ZONE,
        "status" "incidents_status_enum" NOT NULL DEFAULT 'ONGOING',
        "description" text NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_incidents_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_incidents_target_id"
          FOREIGN KEY ("target_id") REFERENCES "monitored_targets"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_incidents_target_status" ON "incidents" ("target_id", "status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_incidents_started_at" ON "incidents" ("started_at" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_incidents_started_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_incidents_target_status"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "incidents"`);

    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_checks_target_checked_at"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "monitoring_checks"`);

    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_targets_is_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_targets_user_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "monitored_targets"`);

    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);

    await queryRunner.query(`DROP TYPE IF EXISTS "incidents_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "monitoring_checks_status_enum"`);
  }
}
