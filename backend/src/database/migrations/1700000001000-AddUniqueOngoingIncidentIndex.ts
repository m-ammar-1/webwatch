import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds a PostgreSQL partial unique index guaranteeing that at most ONE
 * ONGOING incident can exist per monitored target at the database level,
 * while still allowing unlimited historical RESOLVED incidents.
 */
export class AddUniqueOngoingIncidentIndex1700000001000
  implements MigrationInterface
{
  name = 'AddUniqueOngoingIncidentIndex1700000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Safety cleanup in case duplicate ongoing incidents exist before adding the unique index
    await queryRunner.query(`
      WITH ranked AS (
        SELECT id,
               ROW_NUMBER() OVER (PARTITION BY target_id ORDER BY started_at DESC) AS rn
        FROM "incidents"
        WHERE status = 'ONGOING'
      )
      UPDATE "incidents"
      SET status = 'RESOLVED', resolved_at = now()
      WHERE id IN (SELECT id FROM ranked WHERE rn > 1)
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_incidents_one_ongoing_per_target"
      ON "incidents" ("target_id")
      WHERE "status" = 'ONGOING'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_incidents_one_ongoing_per_target"`,
    );
  }
}
