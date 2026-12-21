import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds:
 * 1. Password reset OTP fields (hash, expiry, attempt count, resend cooldown) on users.
 * 2. token_version integer on users to invalidate existing JWT sessions immediately after password reset.
 * 3. email_notifications_enabled boolean preference on users (default true).
 * 4. down_notified_at and recovery_notified_at timestamps on incidents to prevent duplicate alert emails.
 */
export class AddPasswordResetAndNotificationColumns1700000004000
  implements MigrationInterface
{
  name = 'AddPasswordResetAndNotificationColumns1700000004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "password_reset_otp_hash" VARCHAR(255) NULL,
      ADD COLUMN "password_reset_otp_expires_at" TIMESTAMPTZ NULL,
      ADD COLUMN "password_reset_otp_attempts" INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN "password_reset_otp_last_sent_at" TIMESTAMPTZ NULL,
      ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN "email_notifications_enabled" BOOLEAN NOT NULL DEFAULT true
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      ADD CONSTRAINT "CHK_users_password_reset_otp_attempts_non_negative"
      CHECK ("password_reset_otp_attempts" >= 0)
    `);

    await queryRunner.query(`
      ALTER TABLE "incidents"
      ADD COLUMN "down_notified_at" TIMESTAMPTZ NULL,
      ADD COLUMN "recovery_notified_at" TIMESTAMPTZ NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "incidents"
      DROP COLUMN IF EXISTS "recovery_notified_at",
      DROP COLUMN IF EXISTS "down_notified_at"
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      DROP CONSTRAINT IF EXISTS "CHK_users_password_reset_otp_attempts_non_negative"
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "email_notifications_enabled",
      DROP COLUMN IF EXISTS "token_version",
      DROP COLUMN IF EXISTS "password_reset_otp_last_sent_at",
      DROP COLUMN IF EXISTS "password_reset_otp_attempts",
      DROP COLUMN IF EXISTS "password_reset_otp_expires_at",
      DROP COLUMN IF EXISTS "password_reset_otp_hash"
    `);
  }
}
