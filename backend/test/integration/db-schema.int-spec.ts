import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import { renderDbCatalog } from '../support/db-catalog';
import {
  EXPECTED_CHECK_AND_EXCLUSION_CONSTRAINTS,
  EXPECTED_PARTIAL_UNIQUE_INDEXES,
  EXPECTED_TRIGGERS,
  KNOWN_UNINDEXED_FOREIGN_KEYS,
  REQUIRED_EXTENSIONS,
} from './expected-schema';

const sorted = (values: readonly string[]): string[] => [...values].sort();

describe('Схема БД после миграций: то, чего не видит проверка дрейфа Prisma', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeAll(async () => {
    database = await createTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  async function names(query: Promise<{ name: string }[]>): Promise<string[]> {
    return (await query).map((row) => row.name).sort();
  }

  it('содержит ровно ожидаемые CHECK и EXCLUDE ограничения (§5.4)', async () => {
    const actual = await names(prisma.$queryRaw<{ name: string }[]>`
      SELECT conrelid::regclass::text || '.' || conname AS name
      FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace AND contype IN ('c', 'x')`);

    expect(actual).toEqual(sorted(EXPECTED_CHECK_AND_EXCLUSION_CONSTRAINTS));
  });

  it('содержит ровно ожидаемые триггеры', async () => {
    const actual = await names(prisma.$queryRaw<{ name: string }[]>`
      SELECT tgrelid::regclass::text || '.' || tgname AS name
      FROM pg_trigger
      WHERE NOT tgisinternal`);

    expect(actual).toEqual(sorted(EXPECTED_TRIGGERS));
  });

  it('содержит ровно ожидаемые частичные и функциональные UNIQUE-индексы (ADR-5)', async () => {
    const actual = await names(prisma.$queryRaw<{ name: string }[]>`
      SELECT i.indrelid::regclass::text || '.' || c.relname AS name
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      WHERE i.indisunique
        AND c.relnamespace = 'public'::regnamespace
        AND (i.indpred IS NOT NULL OR i.indexprs IS NOT NULL)`);

    expect(actual).toEqual(sorted(EXPECTED_PARTIAL_UNIQUE_INDEXES));
  });

  it('хранит моменты времени только в timestamptz (ADR-19)', async () => {
    const plainTimestamps = await names(prisma.$queryRaw<{ name: string }[]>`
      SELECT table_name || '.' || column_name AS name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND data_type = 'timestamp without time zone'
        AND table_name <> '_prisma_migrations'`);

    // Новое поле DateTime без @db.Timestamptz(3) попадёт сюда
    expect(plainTimestamps).toEqual([]);
  });

  it('индексирует каждый внешний ключ (§5.1); исключения — только известные из DATA-7', async () => {
    const unindexed = await names(prisma.$queryRaw<{ name: string }[]>`
      SELECT c.conrelid::regclass::text || '.' || c.conname AS name
      FROM pg_constraint c
      WHERE c.contype = 'f'
        AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND (SELECT array_agg(x ORDER BY x)
                 FROM unnest((string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(c.conkey, 1)]) x)
              = (SELECT array_agg(x ORDER BY x) FROM unnest(c.conkey) x))`);

    const known = new Set(KNOWN_UNINDEXED_FOREIGN_KEYS);
    const newlyUnindexed = unindexed.filter((fk) => !known.has(fk));
    const nowIndexed = [...known].filter((fk) => !unindexed.includes(fk));

    expect({ newlyUnindexed, nowIndexed }).toEqual({
      newlyUnindexed: [],
      // Индекс добавлен — удалите строку из KNOWN_UNINDEXED_FOREIGN_KEYS
      nowIndexed: [],
    });
  });

  it('устанавливает нужные расширения PostgreSQL', async () => {
    const installed = await names(
      prisma.$queryRaw<
        { name: string }[]
      >`SELECT extname AS name FROM pg_extension`,
    );

    expect(installed).toEqual(expect.arrayContaining([...REQUIRED_EXTENSIONS]));
  });

  it('docs/db-constraints.md совпадает со схемой (обновить: UPDATE_DOCS=1 npm run test:e2e -w backend -- db-schema)', async () => {
    const file = resolve(__dirname, '../../docs/db-constraints.md');
    const current = await renderDbCatalog(prisma);
    if (process.env.UPDATE_DOCS === '1') writeFileSync(file, current);

    expect(readFileSync(file, 'utf8')).toBe(current);
  });

  it('работает с кириллицей без учёта регистра (база создана с UTF-8 локалью)', async () => {
    const [row] = await prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT lower('Съёмка Reels') = 'съёмка reels' AS ok`;

    expect(row?.ok).toBe(true);
  });
});
