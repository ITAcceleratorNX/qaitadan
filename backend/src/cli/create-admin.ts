import { parseArgs } from 'node:util';
import { PrismaClient, Role } from '@prisma/client';
import { normalizeEmail } from '../access/users/normalize-email';
import { generatePassword, hashPassword } from '../platform/security/password';

/**
 * Создаёт администратора с одноразовым паролем (SEC-9): пароль печатается один раз,
 * в базе хранится только bcrypt-хеш. Существующего пользователя команда не меняет.
 *
 *   разработка:  npm run cli:create-admin -w backend -- --email ivan@agency.kz --name "Иван Петров"
 *   production:  node dist/cli/create-admin.js --email ivan@agency.kz --name "Иван Петров"
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CreateAdminInput {
  readonly email: string;
  readonly fullName: string;
}

export interface CreatedAdmin {
  readonly email: string;
  readonly password: string;
}

export async function createAdmin(
  prisma: PrismaClient,
  input: CreateAdminInput,
): Promise<CreatedAdmin> {
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();
  if (!EMAIL.test(email)) {
    throw new Error(`Invalid email: ${input.email}`);
  }
  if (fullName.length < 2) {
    throw new Error('Full name must be at least 2 characters');
  }

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    throw new Error(`User ${email} already exists; nothing was changed`);
  }

  const password = generatePassword();
  await prisma.user.create({
    data: {
      email,
      fullName,
      roles: { create: { role: Role.ADMIN } },
      passwordHash: await hashPassword(password),
    },
  });
  return { email, password };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { email: { type: 'string' }, name: { type: 'string' } },
  });
  if (!values.email || !values.name) {
    throw new Error('Usage: create-admin --email <email> --name "<full name>"');
  }

  const prisma = new PrismaClient();
  try {
    const admin = await createAdmin(prisma, {
      email: values.email,
      fullName: values.name,
    });
    console.log(`Administrator created: ${admin.email}`);
    console.log(`One-time password:     ${admin.password}`);
    console.log(
      'It is shown only once and is not stored. Share it over a secure channel.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
