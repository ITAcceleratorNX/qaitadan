import type { PrismaClient } from '@prisma/client';

/**
 * Содержимое таблиц, а не число строк: видно и правку существующей записи. `pattern` —
 * шаблон LIKE, `names` — таблицы сверх него.
 */
export async function tableContents(
  prisma: Pick<PrismaClient, '$queryRaw' | '$queryRawUnsafe'>,
  pattern: string,
  names: readonly string[] = [],
) {
  const found = await prisma.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name LIKE ${pattern}`;
  const rows = await Promise.all(
    [...names, ...found.map(({ name }) => name)].map(async (table) => {
      const [row] = await prisma.$queryRawUnsafe<
        { rows: number; hash: string | null }[]
      >(
        `SELECT count(*)::int AS rows, md5(string_agg(t::text, '|' ORDER BY t::text)) AS hash FROM "${table}" t`,
      );
      return [table, row] as const;
    }),
  );
  return Object.fromEntries(rows);
}
