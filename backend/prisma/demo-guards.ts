import type { PrismaClient } from '@prisma/client';

export type SeedEnv = Readonly<Record<string, string | undefined>>;

const ALLOWED_ENVIRONMENTS = new Set(['development', 'test']);
export const DEMO_EMAIL_DOMAIN = '@qaitadan.local';

interface DemoCredentials {
  readonly adminEmail: string;
  readonly adminFullName: string;
  readonly adminPassword: string;
  readonly demoPassword: string;
}

/** NODE_ENV должен быть задан явно: незаданное значение на сервере не открывает seed. */
export function assertDemoSeedAllowed(env: SeedEnv): void {
  if (!env.NODE_ENV || !ALLOWED_ENVIRONMENTS.has(env.NODE_ENV)) {
    throw new Error(
      `Demo seed is allowed only with NODE_ENV=development or test (got "${env.NODE_ENV ?? 'unset'}"). ` +
        'Create the first production accounts with the create-user CLI command.',
    );
  }
}

export function readDemoCredentials(env: SeedEnv): DemoCredentials {
  const { ADMIN_PASSWORD, DEMO_PASSWORD } = env;
  if (!ADMIN_PASSWORD || !DEMO_PASSWORD) {
    throw new Error(
      'Set ADMIN_PASSWORD and DEMO_PASSWORD in backend/.env (see .env.example)',
    );
  }
  return {
    adminEmail: (env.ADMIN_EMAIL ?? `admin${DEMO_EMAIL_DOMAIN}`).toLowerCase(),
    adminFullName: env.ADMIN_FULL_NAME ?? 'System Administrator',
    adminPassword: ADMIN_PASSWORD,
    demoPassword: DEMO_PASSWORD,
  };
}

/**
 * Защита от частой ошибки: локальный .env с NODE_ENV=development, а DATABASE_URL указывает
 * на рабочую базу. Если в базе есть пользователи не из демо-набора, seed отказывается работать.
 */
export async function assertDemoDatabase(
  prisma: PrismaClient,
  adminEmail: string,
  env: SeedEnv,
): Promise<void> {
  if (env.SEED_FORCE === 'true') return;
  const foreignUsers = await prisma.user.count({
    where: {
      NOT: [{ email: { endsWith: DEMO_EMAIL_DOMAIN } }, { email: adminEmail }],
    },
  });
  if (foreignUsers > 0) {
    throw new Error(
      `The database has ${foreignUsers} non-demo user(s): it looks like a real database. ` +
        'Check DATABASE_URL. For a local database with your own users, run with SEED_FORCE=true.',
    );
  }
}
