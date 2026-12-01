import { PrismaClient } from '@prisma/client';

/** Роли, под которыми тесты подключаются к базе. */
const LOGIN_ROLES = ['app_migrator', 'app_runtime', 'app_backup'] as const;

export type DatabaseRole = (typeof LOGIN_ROLES)[number];

/** password — SQL-значение: строка в кавычках или NULL, чтобы запретить вход. */
export async function setRolePasswords(
  adminUrl: string,
  password: string,
): Promise<void> {
  const admin = new PrismaClient({ datasourceUrl: adminUrl });
  try {
    for (const role of LOGIN_ROLES) {
      await admin.$executeRawUnsafe(`ALTER ROLE ${role} PASSWORD ${password}`);
    }
  } finally {
    await admin.$disconnect();
  }
}
