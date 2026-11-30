import { parseArgs } from 'node:util';
import { AuditAction, PrismaClient, Role } from '@prisma/client';
import { normalizeEmail } from '../access/users/normalize-email';
import { issueTemporaryPassword } from '../access/users/temporary-password';
import { USER_ROLES_SELECT, toUserView } from '../access/users/user.view';
import { diffChanges } from '../platform/audit/audit-diff';

/**
 * Создаёт первого администратора или первого CEO с одноразовым паролем (SEC-9, §8.3):
 * пароль печатается один раз и действует 72 часа, в базе только bcrypt-хеш. Существующего
 * пользователя команда не меняет. Создание пишется в audit_log без автора.
 *
 *   разработка:  npm run cli:create-user -w backend -- --role CEO --email ivan@agency.kz --name "Иван Петров"
 *   production:  node dist/cli/create-user.js --role CEO --email ivan@agency.kz --name "Иван Петров"
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Только роли, с которых начинается работа: ADMIN создаёт учётные записи, CEO выдаёт
 * роли с доступом к деньгам. Остальные роли назначаются в интерфейсе.
 */
const BOOTSTRAP_ROLES: readonly Role[] = [Role.ADMIN, Role.CEO];

export interface CreateUserInput {
  readonly role: string;
  readonly email: string;
  readonly fullName: string;
}

export interface CreatedUser {
  readonly role: Role;
  readonly email: string;
  readonly password: string;
}

export async function createBootstrapUser(
  prisma: PrismaClient,
  input: CreateUserInput,
): Promise<CreatedUser> {
  const role = BOOTSTRAP_ROLES.find((allowed) => allowed === input.role);
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();
  if (!role) {
    throw new Error(`Role must be one of: ${BOOTSTRAP_ROLES.join(', ')}`);
  }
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

  const { password, data } = await issueTemporaryPassword(new Date());
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email, fullName, ...data, roles: { create: { role } } },
      include: { roles: USER_ROLES_SELECT },
    });
    await tx.auditLog.create({
      data: {
        action: AuditAction.CREATE,
        entityType: 'User',
        entityId: user.id,
        changes: diffChanges(null, toUserView(user)),
      },
    });
  });
  return { role, email, password };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      role: { type: 'string' },
      email: { type: 'string' },
      name: { type: 'string' },
    },
  });
  if (!values.role || !values.email || !values.name) {
    throw new Error(
      `Usage: create-user --role <${BOOTSTRAP_ROLES.join('|')}> --email <email> --name "<full name>"`,
    );
  }

  const prisma = new PrismaClient();
  try {
    const user = await createBootstrapUser(prisma, {
      role: values.role,
      email: values.email,
      fullName: values.name,
    });
    console.log(`User created:      ${user.email} (${user.role})`);
    console.log(`One-time password: ${user.password}`);
    console.log(
      'It is shown only once, is not stored and must be changed within 72 hours.',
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
