import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { TEMPLATE_DATABASE, withDatabase } from '../support/database-url';

declare global {
  var __TEST_PG_CONTAINER__: StartedPostgreSqlContainer | undefined;
}

/** Та же мажорная версия, что в docker-compose, CI и production. */
const POSTGRES_IMAGE = 'postgres:16-alpine';

/**
 * Один раз на прогон (§11.11 плана):
 *  1. PostgreSQL: TEST_DATABASE_URL (CI, своя база) или контейнер Testcontainers;
 *  2. шаблонная база с применёнными миграциями — каждый тестовый файл клонирует её.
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

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: join(__dirname, '..', '..'),
    env: {
      ...process.env,
      DATABASE_URL: withDatabase(adminUrl, TEMPLATE_DATABASE),
    },
    stdio: 'pipe',
  });

  // Переменные окружения, заданные здесь, наследуют процессы Jest-воркеров
  process.env.TEST_ADMIN_DATABASE_URL = adminUrl;
}
