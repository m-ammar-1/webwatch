import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import dataSource from './data-source';
import { User, UserRole } from '../users/entities/user.entity';

const BCRYPT_SALT_ROUNDS = 10;

/**
 * One-time CLI utility to securely create or promote the initial WebWatch ADMIN account.
 *
 * Credentials are read strictly from environment variables (never hardcoded):
 *   ADMIN_NAME     (optional, defaults to "WebWatch Admin")
 *   ADMIN_EMAIL    (required, valid email address)
 *   ADMIN_PASSWORD (required when creating a new account; min 8 chars)
 *
 * Usage (PowerShell):
 *   $env:ADMIN_EMAIL="admin@example.com"; $env:ADMIN_PASSWORD="StrongPassword123!"; npm run admin:seed
 */
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const name = (process.env.ADMIN_NAME || 'WebWatch Admin').trim();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error(
      'ERROR: Please set a valid ADMIN_EMAIL environment variable before running admin:seed.',
    );
    process.exit(1);
  }

  await dataSource.initialize();

  try {
    const userRepo = dataSource.getRepository(User);
    const existing = await userRepo.findOne({ where: { email } });

    if (existing) {
      await userRepo.update(
        { id: existing.id },
        {
          role: UserRole.ADMIN,
          emailVerified: true,
          isActive: true,
        },
      );
      console.log(
        `SUCCESS: Existing account "${email}" has been promoted to ADMIN (verified & active).`,
      );
      return;
    }

    if (password.length < 8) {
      console.error(
        'ERROR: ADMIN_PASSWORD must be at least 8 characters when creating a new admin account.',
      );
      process.exit(1);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    const adminUser = userRepo.create({
      name: name || 'WebWatch Admin',
      email,
      password: passwordHash,
      role: UserRole.ADMIN,
      isActive: true,
      emailVerified: true,
    });

    await userRepo.save(adminUser);
    console.log(
      `SUCCESS: Initial ADMIN account created for "${email}" (verified & active).`,
    );
  } finally {
    await dataSource.destroy();
  }
}

seedAdmin().catch((err) => {
  console.error('Failed to seed admin account:', err?.message || err);
  process.exit(1);
});
