import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';

/**
 * Public-safe user shape returned to controllers and API clients.
 * Password hash and all OTP security fields are intentionally omitted.
 */
export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  emailVerified: boolean;
  emailNotificationsEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  /**
   * Convert a User entity into a safe response object without password or OTP fields.
   */
  toSafeUser(user: User): SafeUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role ?? UserRole.USER,
      isActive: user.isActive ?? true,
      emailVerified: Boolean(user.emailVerified),
      emailNotificationsEnabled: user.emailNotificationsEnabled ?? true,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalizedEmail = email.trim().toLowerCase();
    return this.usersRepository.findOne({ where: { email: normalizedEmail } });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    const normalizedEmail = email.trim().toLowerCase();
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email: normalizedEmail })
      .getOne();
  }

  async findByEmailWithOtp(
    email: string,
    manager?: EntityManager,
  ): Promise<User | null> {
    const repo = manager ? manager.getRepository(User) : this.usersRepository;
    const normalizedEmail = email.trim().toLowerCase();
    return repo
      .createQueryBuilder('user')
      .addSelect([
        'user.emailOtpHash',
        'user.emailOtpExpiresAt',
        'user.emailOtpAttempts',
        'user.emailOtpLastSentAt',
      ])
      .where('user.email = :email', { email: normalizedEmail })
      .getOne();
  }

  async findByEmailWithPasswordResetOtp(
    email: string,
    manager?: EntityManager,
  ): Promise<User | null> {
    const repo = manager ? manager.getRepository(User) : this.usersRepository;
    const normalizedEmail = email.trim().toLowerCase();
    return repo
      .createQueryBuilder('user')
      .addSelect([
        'user.passwordResetOtpHash',
        'user.passwordResetOtpExpiresAt',
        'user.passwordResetOtpAttempts',
        'user.passwordResetOtpLastSentAt',
      ])
      .where('user.email = :email', { email: normalizedEmail })
      .getOne();
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async create(
    data: {
      name: string;
      email: string;
      passwordHash: string;
      emailVerified?: boolean;
      emailOtpHash?: string | null;
      emailOtpExpiresAt?: Date | null;
      emailOtpAttempts?: number;
      emailOtpLastSentAt?: Date | null;
    },
    manager?: EntityManager,
  ): Promise<SafeUser> {
    const repo = manager ? manager.getRepository(User) : this.usersRepository;
    const user = repo.create({
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      password: data.passwordHash,
      role: UserRole.USER,
      isActive: true,
      emailVerified: data.emailVerified ?? false,
      emailNotificationsEnabled: true,
      tokenVersion: 0,
      emailOtpHash: data.emailOtpHash ?? null,
      emailOtpExpiresAt: data.emailOtpExpiresAt ?? null,
      emailOtpAttempts: data.emailOtpAttempts ?? 0,
      emailOtpLastSentAt: data.emailOtpLastSentAt ?? null,
    });

    const savedUser = await repo.save(user);
    return this.toSafeUser(savedUser);
  }

  async updateOtp(
    userId: string,
    data: {
      emailOtpHash: string | null;
      emailOtpExpiresAt: Date | null;
      emailOtpAttempts: number;
      emailOtpLastSentAt?: Date | null;
    },
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager ? manager.getRepository(User) : this.usersRepository;
    const updatePayload: Partial<User> = {
      emailOtpHash: data.emailOtpHash,
      emailOtpExpiresAt: data.emailOtpExpiresAt,
      emailOtpAttempts: data.emailOtpAttempts,
    };

    if (data.emailOtpLastSentAt !== undefined) {
      updatePayload.emailOtpLastSentAt = data.emailOtpLastSentAt;
    }

    await repo.update({ id: userId }, updatePayload);
  }

  async updatePasswordResetOtp(
    userId: string,
    data: {
      passwordResetOtpHash: string | null;
      passwordResetOtpExpiresAt: Date | null;
      passwordResetOtpAttempts: number;
      passwordResetOtpLastSentAt?: Date | null;
    },
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager ? manager.getRepository(User) : this.usersRepository;
    const updatePayload: Partial<User> = {
      passwordResetOtpHash: data.passwordResetOtpHash,
      passwordResetOtpExpiresAt: data.passwordResetOtpExpiresAt,
      passwordResetOtpAttempts: data.passwordResetOtpAttempts,
    };

    if (data.passwordResetOtpLastSentAt !== undefined) {
      updatePayload.passwordResetOtpLastSentAt = data.passwordResetOtpLastSentAt;
    }

    await repo.update({ id: userId }, updatePayload);
  }

  /**
   * Atomically updates password hash, increments token_version to invalidate
   * all previously issued JWT sessions, and clears all password reset OTP fields.
   */
  async resetPasswordAndInvalidateSessions(
    userId: string,
    newPasswordHash: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager ? manager.getRepository(User) : this.usersRepository;
    await repo
      .createQueryBuilder()
      .update(User)
      .set({
        password: newPasswordHash,
        tokenVersion: () => '"token_version" + 1',
        passwordResetOtpHash: null,
        passwordResetOtpExpiresAt: null,
        passwordResetOtpAttempts: 0,
      })
      .where('id = :id', { id: userId })
      .execute();
  }

  async markEmailVerified(
    userId: string,
    manager?: EntityManager,
  ): Promise<SafeUser | null> {
    const repo = manager ? manager.getRepository(User) : this.usersRepository;
    await repo.update(
      { id: userId },
      {
        emailVerified: true,
        emailOtpHash: null,
        emailOtpExpiresAt: null,
        emailOtpAttempts: 0,
      },
    );
    const updated = await repo.findOne({ where: { id: userId } });
    return updated ? this.toSafeUser(updated) : null;
  }

  async updateNotificationPreference(
    userId: string,
    enabled: boolean,
  ): Promise<SafeUser | null> {
    await this.usersRepository.update(
      { id: userId },
      { emailNotificationsEnabled: enabled },
    );
    const updated = await this.usersRepository.findOne({ where: { id: userId } });
    return updated ? this.toSafeUser(updated) : null;
  }
}
