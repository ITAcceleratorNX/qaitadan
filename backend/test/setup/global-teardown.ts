import { PrismaClient } from '@prisma/client';
import { setRolePasswords } from '../support/database-roles';
import {
  TEMPLATE_DATABASE,
  TEST_DATABASE_PREFIX,
} from '../support/database-url';

/**
 * Убирает за собой. Контейнер останавливается. На внешнем сервере удаляются тестовые базы,
 * а роли остаются, но без пароля: войти под ними нельзя.
 */
export default async function globalTeardown(): Promise<void> {
  const container = globalThis.__TEST_PG_CONTAINER__;
  if (container) {
    await container.stop();
    return;
  }

  const adminUrl = process.env.TEST_ADMIN_DATABASE_URL;
  if (!adminUrl) return;

  const admin = new PrismaClient({ datasourceUrl: adminUrl });
  try {
    const databases = await admin.$queryRaw<{ datname: string }[]>`
      SELECT datname FROM pg_database WHERE datname LIKE ${`${TEST_DATABASE_PREFIX}%`}`;
    for (const { datname } of databases) {
      await admin.$executeRawUnsafe(
        `DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`,
      );
    }
    await admin.$executeRawUnsafe(
      `DROP DATABASE IF EXISTS "${TEMPLATE_DATABASE}" WITH (FORCE)`,
    );
  } finally {
    await admin.$disconnect();
  }
  await setRolePasswords(adminUrl, 'NULL');
}
