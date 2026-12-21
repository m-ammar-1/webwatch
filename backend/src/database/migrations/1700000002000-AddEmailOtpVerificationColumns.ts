import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds Email OTP verification columns to the users table.
 *
 * IMPORTANT:
 * Existing accounts created before this migration are marked email_verified = true
 * so they remain immediately usable. The column default is then switched to false
 * so every newly registered account must verify its email via 6-digit OTP.
 */
export class AddEmailOtpVerificationColumns1700000002000
  implements MigrationInterface
{
  name = 'AddEmailOtpVerificationColumns1700000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add email_verified with temporary default TRUE so existing users stay verified
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "email_verified" BOOLEAN NOT NULL DEFAULT true
    `);

    // 2. Change default to FALSE for all new registrations going forward
    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "email_verified" SET DEFAULT false
    `);

    // 3. Add OTP hash, expiry, failed-attempt counter, and resend cooldown timestamp
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "email_otp_hash" VARCHAR(255) NULL,
      ADD COLUMN "email_otp_expires_at" TIMESTAMPTZ NULL,
      ADD COLUMN "email_otp_attempts" INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN "email_otp_last_sent_at" TIMESTAMPTZ NULL
    `);

    // 4. Enforce non-negative OTP attempts at the database level
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD CONSTRAINT "CHK_users_email_otp_attempts_non_negative"
      CHECK ("email_otp_attempts" >= 0)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP CONSTRAINT IF EXISTS "CHK_users_email_otp_attempts_non_negative"
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "email_otp_last_sent_at",
      DROP COLUMN IF EXISTS "email_otp_attempts",
      DROP COLUMN IF EXISTS "email_otp_expires_at",
      DROP COLUMN IF EXISTS "email_otp_hash",
      DROP COLUMN IF EXISTS "email_verified"
    `);
  }
}
