import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds RBAC role (USER | ADMIN) and account active status (is_active) to users.
 *
 * All existing users automatically receive role = 'USER' and is_active = true.
 */
export class AddUserRoleAndActiveStatus1700000003000
  implements MigrationInterface
{
  name = 'AddUserRoleAndActiveStatus1700000003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."users_role_enum" AS ENUM ('USER', 'ADMIN')
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "role" "public"."users_role_enum" NOT NULL DEFAULT 'USER',
      ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_users_role" ON "users" ("role")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_role"`);

    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "is_active",
      DROP COLUMN IF EXISTS "role"
    `);

    await queryRunner.query(`DROP TYPE IF EXISTS "public"."users_role_enum"`);
  }
}
