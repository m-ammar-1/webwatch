import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { MonitoredTarget } from '../../targets/entities/monitored-target.entity';

export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

/**
 * Represents a registered WebWatch user account.
 * One user can own many monitored targets.
 */
@Entity({ name: 'users' })
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  // select: false ensures the bcrypt password hash is never accidentally returned in queries
  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  @Column({
    type: 'enum',
    enum: UserRole,
    enumName: 'users_role_enum',
    default: UserRole.USER,
  })
  role: UserRole;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'email_verified', type: 'boolean', default: false })
  emailVerified: boolean;

  @Column({ name: 'email_notifications_enabled', type: 'boolean', default: true })
  emailNotificationsEnabled: boolean;

  // Incremented on password reset to immediately invalidate all previously issued JWT sessions
  @Column({ name: 'token_version', type: 'integer', default: 0 })
  tokenVersion: number;

  // select: false ensures sensitive OTP hashes and rate-limit metadata stay server-side
  @Column({
    name: 'email_otp_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  emailOtpHash: string | null;

  @Column({
    name: 'email_otp_expires_at',
    type: 'timestamptz',
    nullable: true,
    select: false,
  })
  emailOtpExpiresAt: Date | null;

  @Column({
    name: 'email_otp_attempts',
    type: 'integer',
    default: 0,
    select: false,
  })
  emailOtpAttempts: number;

  @Column({
    name: 'email_otp_last_sent_at',
    type: 'timestamptz',
    nullable: true,
    select: false,
  })
  emailOtpLastSentAt: Date | null;

  @Column({
    name: 'password_reset_otp_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  passwordResetOtpHash: string | null;

  @Column({
    name: 'password_reset_otp_expires_at',
    type: 'timestamptz',
    nullable: true,
    select: false,
  })
  passwordResetOtpExpiresAt: Date | null;

  @Column({
    name: 'password_reset_otp_attempts',
    type: 'integer',
    default: 0,
    select: false,
  })
  passwordResetOtpAttempts: number;

  @Column({
    name: 'password_reset_otp_last_sent_at',
    type: 'timestamptz',
    nullable: true,
    select: false,
  })
  passwordResetOtpLastSentAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => MonitoredTarget, (target) => target.user)
  targets: MonitoredTarget[];
}
