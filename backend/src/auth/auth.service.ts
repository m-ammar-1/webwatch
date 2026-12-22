import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'node:crypto';
import { UsersService, SafeUser } from '../users/users.service';
import { EmailService } from '../email/email.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

const BCRYPT_SALT_ROUNDS = 10;
const OTP_EXPIRY_MINUTES = 10;
const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_RESEND_COOLDOWN_MS = OTP_RESEND_COOLDOWN_SECONDS * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Registers a new unverified user and sends a 6-digit verification OTP via SMTP:
   * 1. Validates password confirmation and duplicate email
   * 2. Hashes password and CSPRNG 6-digit OTP using bcrypt
   * 3. Creates user with emailVerified = false inside a DB transaction
   * 4. Sends OTP email; if SMTP fails, rolls back so no orphan unverified user remains
   * 5. Does NOT issue a JWT or authenticate the unverified account
   */
  async register(dto: RegisterDto): Promise<{
    user: SafeUser;
    requiresEmailVerification: true;
    resendCooldownSeconds: number;
  }> {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const existingUser = await this.usersService.findByEmail(dto.email);
    if (existingUser) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);
    const otp = this.generateSecureOtp();
    const otpHash = await bcrypt.hash(otp, BCRYPT_SALT_ROUNDS);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);

    const user = await this.dataSource.transaction(async (manager) => {
      const createdUser = await this.usersService.create(
        {
          name: dto.name,
          email: dto.email,
          passwordHash,
          emailVerified: false,
          emailOtpHash: otpHash,
          emailOtpExpiresAt: expiresAt,
          emailOtpAttempts: 0,
          emailOtpLastSentAt: now,
        },
        manager,
      );

      // Dispatch email before committing; if SMTP fails, the transaction rolls back cleanly
      await this.emailService.sendOtpVerificationEmail({
        to: createdUser.email,
        name: createdUser.name,
        otp,
        expiresInMinutes: OTP_EXPIRY_MINUTES,
      });

      return createdUser;
    });

    return {
      user,
      requiresEmailVerification: true,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
  }

  /**
   * Verifies a 6-digit email OTP code:
   * - Rejects unknown accounts, expired OTPs, wrong OTPs, and >5 incorrect attempts
   * - Single-use: clears OTP hash, expiry, and attempt counter on success
   */
  async verifyEmail(dto: VerifyEmailDto): Promise<{
    message: string;
    user: SafeUser;
  }> {
    const user = await this.usersService.findByEmailWithOtp(dto.email);

    if (!user) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid verification code.',
        code: 'OTP_INVALID',
      });
    }

    if (user.emailVerified) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'This email address is already verified. You can sign in now.',
        code: 'ALREADY_VERIFIED',
      });
    }

    if (user.emailOtpAttempts >= OTP_MAX_ATTEMPTS) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message:
            'Too many incorrect verification attempts. Please request a new verification code.',
          code: 'OTP_MAX_ATTEMPTS',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!user.emailOtpHash || !user.emailOtpExpiresAt) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'No active verification code found. Please request a new code.',
        code: 'OTP_EXPIRED',
      });
    }

    if (user.emailOtpExpiresAt.getTime() <= Date.now()) {
      // Clear expired hash so it cannot linger
      await this.usersService.updateOtp(user.id, {
        emailOtpHash: null,
        emailOtpExpiresAt: null,
        emailOtpAttempts: user.emailOtpAttempts,
      });

      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Verification code has expired. Please request a new code.',
        code: 'OTP_EXPIRED',
      });
    }

    const isMatch = await bcrypt.compare(dto.otp, user.emailOtpHash);

    if (!isMatch) {
      const nextAttempts = user.emailOtpAttempts + 1;
      const reachedLimit = nextAttempts >= OTP_MAX_ATTEMPTS;

      await this.usersService.updateOtp(user.id, {
        // Invalidate current OTP once attempt limit is reached
        emailOtpHash: reachedLimit ? null : user.emailOtpHash,
        emailOtpExpiresAt: reachedLimit ? null : user.emailOtpExpiresAt,
        emailOtpAttempts: nextAttempts,
      });

      if (reachedLimit) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message:
              'Too many incorrect verification attempts. Please request a new verification code.',
            code: 'OTP_MAX_ATTEMPTS',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid verification code. Please check the 6-digit code and try again.',
        code: 'OTP_INVALID',
        remainingAttempts: OTP_MAX_ATTEMPTS - nextAttempts,
      });
    }

    const verifiedUser = await this.usersService.markEmailVerified(user.id);
    if (!verifiedUser) {
      throw new BadRequestException('Unable to complete email verification.');
    }

    return {
      message: 'Email verified successfully. You can now sign in.',
      user: verifiedUser,
    };
  }

  /**
   * Generates and emails a fresh 6-digit OTP for an unverified user:
   * - Enforces 60-second resend cooldown
   * - Invalidates the previous OTP and resets attempt counter
   * - Rolls back DB update if SMTP delivery fails
   */
  async resendOtp(dto: ResendOtpDto): Promise<{
    message: string;
    resendCooldownSeconds: number;
  }> {
    const user = await this.usersService.findByEmailWithOtp(dto.email);

    // Avoid revealing whether an unknown email exists in the database
    if (!user) {
      return {
        message:
          'If an unverified account exists for this email, a new verification code has been sent.',
        resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      };
    }

    if (user.emailVerified) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'This email address is already verified. Please sign in.',
        code: 'ALREADY_VERIFIED',
      });
    }

    if (user.emailOtpLastSentAt) {
      const elapsedMs = Date.now() - user.emailOtpLastSentAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil(
          (OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000,
        );
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: `Please wait ${retryAfterSeconds} seconds before requesting a new verification code.`,
            code: 'OTP_RESEND_COOLDOWN',
            retryAfterSeconds,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const otp = this.generateSecureOtp();
    const otpHash = await bcrypt.hash(otp, BCRYPT_SALT_ROUNDS);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);

    await this.dataSource.transaction(async (manager) => {
      await this.usersService.updateOtp(
        user.id,
        {
          emailOtpHash: otpHash,
          emailOtpExpiresAt: expiresAt,
          emailOtpAttempts: 0,
          emailOtpLastSentAt: now,
        },
        manager,
      );

      await this.emailService.sendOtpVerificationEmail({
        to: user.email,
        name: user.name,
        otp,
        expiresInMinutes: OTP_EXPIRY_MINUTES,
      });
    });

    return {
      message: 'A new verification code has been sent to your email.',
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
  }

  /**
   * Authenticates an existing verified user with email and password.
   * Password is checked first so unverified status is never disclosed to wrong-password probes.
   */
  async login(dto: LoginDto): Promise<{ user: SafeUser; token: string }> {
    const userWithPassword = await this.usersService.findByEmailWithPassword(
      dto.email,
    );

    if (!userWithPassword) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      userWithPassword.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!userWithPassword.isActive) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        message: 'This account has been deactivated by an administrator.',
        code: 'ACCOUNT_DEACTIVATED',
      });
    }

    if (!userWithPassword.emailVerified) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        message: 'Please verify your email address before signing in.',
        code: 'EMAIL_NOT_VERIFIED',
        email: userWithPassword.email,
      });
    }

    const safeUser = this.usersService.toSafeUser(userWithPassword);
    const token = await this.signToken(safeUser, userWithPassword.tokenVersion ?? 0);
    return { user: safeUser, token };
  }

  /**
   * Initiates password recovery:
   * - Always returns a generic success message so unregistered emails are never enumerated.
   * - Enforces 60-second resend cooldown for active accounts.
   * - Generates a CSPRNG 6-digit OTP, stores bcrypt hash with 10-minute expiry, and emails it.
   */
  async forgotPassword(dto: ForgotPasswordDto): Promise<{
    message: string;
    resendCooldownSeconds: number;
  }> {
    const genericResponse = {
      message:
        'If an account with that email exists, a 6-digit password reset code has been sent.',
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };

    const user = await this.usersService.findByEmailWithPasswordResetOtp(
      dto.email,
    );

    if (!user || !user.isActive || !user.emailVerified) {
      return genericResponse;
    }

    if (user.passwordResetOtpLastSentAt) {
      const elapsedMs = Date.now() - user.passwordResetOtpLastSentAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil(
          (OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000,
        );
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: `Please wait ${retryAfterSeconds} seconds before requesting another reset code.`,
            code: 'RESET_OTP_COOLDOWN',
            retryAfterSeconds,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const otp = this.generateSecureOtp();
    const otpHash = await bcrypt.hash(otp, BCRYPT_SALT_ROUNDS);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);

    await this.dataSource.transaction(async (manager) => {
      await this.usersService.updatePasswordResetOtp(
        user.id,
        {
          passwordResetOtpHash: otpHash,
          passwordResetOtpExpiresAt: expiresAt,
          passwordResetOtpAttempts: 0,
          passwordResetOtpLastSentAt: now,
        },
        manager,
      );

      await this.emailService.sendPasswordResetOtpEmail({
        to: user.email,
        name: user.name,
        otp,
        expiresInMinutes: OTP_EXPIRY_MINUTES,
      });
    });

    return genericResponse;
  }

  /**
   * Verifies the 6-digit reset OTP, updates the bcrypt password hash,
   * invalidates all existing JWT sessions via tokenVersion++, and clears the OTP (single-use).
   * Never automatically logs the user in.
   */
  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const user = await this.usersService.findByEmailWithPasswordResetOtp(
      dto.email,
    );

    if (!user || !user.isActive) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid or expired password reset code.',
        code: 'RESET_OTP_INVALID',
      });
    }

    if (user.passwordResetOtpAttempts >= OTP_MAX_ATTEMPTS) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message:
            'Too many incorrect reset attempts. Please request a new reset code.',
          code: 'RESET_OTP_MAX_ATTEMPTS',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!user.passwordResetOtpHash || !user.passwordResetOtpExpiresAt) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid or expired password reset code.',
        code: 'RESET_OTP_EXPIRED',
      });
    }

    if (user.passwordResetOtpExpiresAt.getTime() <= Date.now()) {
      await this.usersService.updatePasswordResetOtp(user.id, {
        passwordResetOtpHash: null,
        passwordResetOtpExpiresAt: null,
        passwordResetOtpAttempts: user.passwordResetOtpAttempts,
      });

      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Password reset code has expired. Please request a new code.',
        code: 'RESET_OTP_EXPIRED',
      });
    }

    const isMatch = await bcrypt.compare(dto.otp, user.passwordResetOtpHash);

    if (!isMatch) {
      const nextAttempts = user.passwordResetOtpAttempts + 1;
      const reachedLimit = nextAttempts >= OTP_MAX_ATTEMPTS;

      await this.usersService.updatePasswordResetOtp(user.id, {
        passwordResetOtpHash: reachedLimit ? null : user.passwordResetOtpHash,
        passwordResetOtpExpiresAt: reachedLimit
          ? null
          : user.passwordResetOtpExpiresAt,
        passwordResetOtpAttempts: nextAttempts,
      });

      if (reachedLimit) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message:
              'Too many incorrect reset attempts. Please request a new reset code.',
            code: 'RESET_OTP_MAX_ATTEMPTS',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid password reset code. Please check the 6-digit code and try again.',
        code: 'RESET_OTP_INVALID',
        remainingAttempts: OTP_MAX_ATTEMPTS - nextAttempts,
      });
    }

    const newPasswordHash = await bcrypt.hash(
      dto.newPassword,
      BCRYPT_SALT_ROUNDS,
    );
    await this.usersService.resetPasswordAndInvalidateSessions(
      user.id,
      newPasswordHash,
    );

    return {
      message:
        'Password reset successful. All previous sessions have been signed out. Please sign in with your new password.',
    };
  }

  async updateNotificationPreference(
    userId: string,
    emailNotificationsEnabled: boolean,
  ): Promise<{ message: string; user: SafeUser }> {
    const updated = await this.usersService.updateNotificationPreference(
      userId,
      emailNotificationsEnabled,
    );
    if (!updated) {
      throw new UnauthorizedException('User account not found');
    }
    return {
      message: emailNotificationsEnabled
        ? 'Email incident notifications enabled.'
        : 'Email incident notifications disabled.',
      user: updated,
    };
  }

  /**
   * Cryptographically secure 6-digit numeric OTP using Node.js crypto.randomInt.
   */
  private generateSecureOtp(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  private async signToken(user: SafeUser, tokenVersion: number): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
      tokenVersion,
    });
  }
}
