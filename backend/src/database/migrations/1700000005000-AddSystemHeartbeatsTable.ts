import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds a lightweight system_heartbeats table in PostgreSQL to durably record
 * Monitoring Scheduler cycle completions and Email Service delivery heartbeats
 * across restarts and free-tier sleep cycles.
 */
export class AddSystemHeartbeatsTable1700000005000
  implements MigrationInterface
{
  name = 'AddSystemHeartbeatsTable1700000005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "system_heartbeats" (
        "service_key" VARCHAR(64) NOT NULL,
        "last_run_at" TIMESTAMPTZ NULL,
        "last_success_at" TIMESTAMPTZ NULL,
        "last_status" VARCHAR(32) NOT NULL DEFAULT 'IDLE',
        "targets_processed" INTEGER NOT NULL DEFAULT 0,
        "successful_checks" INTEGER NOT NULL DEFAULT 0,
        "failed_checks" INTEGER NOT NULL DEFAULT 0,
        "last_duration_ms" INTEGER NULL,
        "last_error" TEXT NULL,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_system_heartbeats_service_key" PRIMARY KEY ("service_key")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "system_heartbeats"`);
  }
}
