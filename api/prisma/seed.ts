import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, UserRole } from '../generated/prisma/client';

async function main() {
  const connectionString = process.env.DATABASE_URL;
  const name = process.env.PLATFORM_ADMIN_NAME?.trim();
  const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.PLATFORM_ADMIN_PASSWORD;

  if (!connectionString || !name || !email || !password) {
    throw new Error(
      'DATABASE_URL, PLATFORM_ADMIN_NAME, PLATFORM_ADMIN_EMAIL, and PLATFORM_ADMIN_PASSWORD must be configured.',
    );
  }

  if (password.length < 12) {
    throw new Error('Platform admin password must be at least 12 characters.');
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new Error(
        'An account with this email already exists. Choose a different email; this script will not modify existing accounts.',
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: UserRole.PLATFORM_SUPER_ADMIN,
        schoolId: null,
      },
    });

    console.log('Platform Super Admin created successfully.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Platform admin seed failed:', error.message);
  process.exitCode = 1;
});
