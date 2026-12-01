import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { DatabaseLocaleCheck } from '../../src/platform/database/database-locale.check';
import type { PrismaService } from '../../src/platform/database/prisma.service';
import { createTestDatabase } from '../support/database';
import {
  TEST_DATABASE_PREFIX,
  requiredEnv,
  withDatabase,
} from '../support/database-url';

describe('Проверка локали базы при старте (§14.5 плана)', () => {
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

  beforeEach(() => warn.mockClear());
  afterAll(() => {
    warn.mockRestore();
  });

  async function warningsFor(url: string): Promise<unknown[]> {
    const prisma = new PrismaClient({ datasourceUrl: url });
    try {
      await new DatabaseLocaleCheck(
        prisma as unknown as PrismaService,
      ).onApplicationBootstrap();
    } finally {
      await prisma.$disconnect();
    }
    return warn.mock.calls.map(([message]) => message as unknown);
  }

  it('на базе с UTF-8 локалью предупреждений нет, сама проверка работает', async () => {
    const database = await createTestDatabase();
    try {
      expect(await warningsFor(database.url)).toEqual([]);
    } finally {
      await database.drop();
    }
  });

  it('предупреждает, если база создана с локалью C', async () => {
    const adminUrl = requiredEnv('TEST_ADMIN_DATABASE_URL');
    const name = `${TEST_DATABASE_PREFIX}locale_${randomBytes(4).toString('hex')}`;
    const admin = new PrismaClient({ datasourceUrl: adminUrl });
    try {
      await admin.$executeRawUnsafe(
        `CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
      );
      expect(await warningsFor(withDatabase(adminUrl, name))).toEqual([
        expect.stringContaining('LC_CTYPE is "C"'),
      ]);
    } finally {
      await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}"`);
      await admin.$disconnect();
    }
  });
});
