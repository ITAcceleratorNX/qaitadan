import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import type { DatabaseRole } from './database-roles';
import {
  TEMPLATE_DATABASE,
  TEST_DATABASE_PREFIX,
  requiredEnv,
  withDatabase,
  withRole,
} from './database-url';

export interface TestDatabase {
  /** Подключение администратора: подготовка данных и проверка схемы. */
  readonly url: string;
  /** Подключение роли с её настоящими правами. */
  urlFor(role: DatabaseRole): string;
  drop(): Promise<void>;
}

const MAX_CLONE_ATTEMPTS = 10;

async function withAdmin<T>(
  action: (admin: PrismaClient) => Promise<T>,
): Promise<T> {
  const admin = new PrismaClient({
    datasourceUrl: requiredEnv('TEST_ADMIN_DATABASE_URL'),
  });
  try {
    return await action(admin);
  } finally {
    await admin.$disconnect();
  }
}

function isTemplateBusy(error: unknown): boolean {
  return (
    error instanceof Error &&
    /being accessed by other users/.test(error.message)
  );
}

async function createDatabase(template: string): Promise<TestDatabase> {
  const worker = process.env.JEST_WORKER_ID ?? '0';
  const name = `${TEST_DATABASE_PREFIX}${worker}_${randomBytes(4).toString('hex')}`;

  await withAdmin(async (admin) => {
    // Параллельные воркеры клонируют один шаблон: при конфликте повторяем
    for (let attempt = 1; ; attempt += 1) {
      try {
        await admin.$executeRawUnsafe(
          `CREATE DATABASE "${name}" TEMPLATE "${template}"`,
        );
        return;
      } catch (error) {
        if (!isTemplateBusy(error) || attempt >= MAX_CLONE_ATTEMPTS) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 100 * attempt));
      }
    }
  });

  const url = withDatabase(requiredEnv('TEST_ADMIN_DATABASE_URL'), name);
  return {
    url,
    urlFor: (role) => withRole(url, role, requiredEnv('TEST_ROLE_PASSWORD')),
    drop: () =>
      withAdmin(async (admin) => {
        await admin.$executeRawUnsafe(
          `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
        );
      }),
  };
}

/**
 * Отдельная база для тестового файла — копия шаблона с применёнными миграциями.
 * Копирование занимает доли секунды; тестовые файлы не мешают друг другу.
 */
export function createTestDatabase(): Promise<TestDatabase> {
  return createDatabase(TEMPLATE_DATABASE);
}

/** Пустая база без миграций — для теста самих миграций. */
export function createEmptyDatabase(): Promise<TestDatabase> {
  return createDatabase('template1');
}
