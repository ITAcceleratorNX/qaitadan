import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { setRolePasswords } from '../support/database-roles';
import {
  TEMPLATE_DATABASE,
  withDatabase,
  withRole,
} from '../support/database-url';
import { executeDbScript, runPrisma } from '../support/prisma-cli';

declare global {
  var __TEST_PG_CONTAINER__: StartedPostgreSqlContainer | undefined;
}

/** Та же мажорная версия, что в docker-compose, CI и production. */
const POSTGRES_IMAGE = 'postgres:16-alpine';

/**
 * Один раз на прогон (§11.11 плана):
 *  1. PostgreSQL: TEST_DATABASE_URL (CI, своя база) или контейнер Testcontainers;
 *  2. шаблонная база, которую клонирует каждый тестовый файл. Она готовится так же, как
 *     в production: роли, миграции от app_migrator и права (infra/db). Приложение в тестах
 *     работает под app_runtime, поэтому нехватка прав обнаружится здесь.
 */
export default async function globalSetup(): Promise<void> {
  let adminUrl = process.env.TEST_DATABASE_URL;
  if (!adminUrl) {
    const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
    globalThis.__TEST_PG_CONTAINER__ = container;
    adminUrl = container.getConnectionUri();
  }

  const admin = new PrismaClient({ datasourceUrl: adminUrl });
  try {
    await admin.$executeRawUnsafe(
      `DROP DATABASE IF EXISTS "${TEMPLATE_DATABASE}" WITH (FORCE)`,
    );
    await admin.$executeRawUnsafe(`CREATE DATABASE "${TEMPLATE_DATABASE}"`);
  } finally {
    await admin.$disconnect();
  }

  // Пароль новый при каждом запуске и нигде не хранится; его сбрасывает global-teardown
  const password = randomBytes(16).toString('hex');
  const templateUrl = withDatabase(adminUrl, TEMPLATE_DATABASE);
  executeDbScript(templateUrl, 'roles.sql');
  await setRolePasswords(templateUrl, `'${password}'`);

  const migratorUrl = withRole(templateUrl, 'app_migrator', password);
  runPrisma(migratorUrl, 'migrate', 'deploy');
  executeDbScript(migratorUrl, 'grants.sql');

  // Переменные окружения, заданные здесь, наследуют процессы Jest-воркеров
  process.env.TEST_ADMIN_DATABASE_URL = adminUrl;
  process.env.TEST_ROLE_PASSWORD = password;
}
