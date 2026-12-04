import type { PrismaClient } from '@prisma/client';

interface Row {
  readonly table: string;
  readonly name: string;
  readonly kind: string;
  readonly definition: string;
}

/** Порядок и подписи видов в таблице. */
const KINDS: readonly (readonly [string, string])[] = [
  ['c', 'CHECK'],
  ['x', 'EXCLUDE'],
  ['u', 'UNIQUE'],
  ['i', 'UNIQUE (индекс)'],
  ['f', 'FK'],
  ['t', 'Триггер'],
];
const LABELS = new Map(KINDS);
const ORDER = new Map(KINDS.map(([kind], index) => [kind, index]));

/** Сравнение без учёта локали машины: порядок одинаков везде. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Ячейка таблицы Markdown: «|» внутри кода разорвал бы строку. */
const cell = (text: string) =>
  text.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');

/** Определение без имени и таблицы: они уже есть в строке. */
function shorten({ kind, definition }: Row): string {
  if (kind === 'i') {
    return definition.replace(
      /^CREATE UNIQUE INDEX \S+ ON \S+ USING btree /,
      '',
    );
  }
  if (kind === 't') {
    return definition
      .replace(/^CREATE (CONSTRAINT )?TRIGGER \S+ /, '')
      .replace(/ ON \S+ /, ' ');
  }
  return definition;
}

/**
 * Каталог ограничений из базы после миграций — backend/docs/db-constraints.md. Первичные
 * ключи и NOT NULL не перечисляются: они видны в schema.prisma.
 */
export async function renderDbCatalog(prisma: PrismaClient): Promise<string> {
  const rows = [
    ...(await prisma.$queryRaw<Row[]>`
      SELECT conrelid::regclass::text AS table, conname AS name, contype::text AS kind,
             pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace AND contype IN ('c', 'x', 'u', 'f')`),
    // Prisma создаёт UNIQUE индексом, а не ограничением; частичные UNIQUE — тоже индексы
    ...(await prisma.$queryRaw<Row[]>`
      SELECT i.indrelid::regclass::text AS table, c.relname AS name, 'i' AS kind,
             pg_get_indexdef(i.indexrelid) AS definition
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      WHERE i.indisunique AND NOT i.indisprimary
        AND c.relnamespace = 'public'::regnamespace
        AND i.indrelid::regclass::text <> '_prisma_migrations'
        AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = i.indexrelid)`),
    ...(await prisma.$queryRaw<Row[]>`
      SELECT tgrelid::regclass::text AS table, tgname AS name, 't' AS kind,
             pg_get_triggerdef(oid) AS definition
      FROM pg_trigger
      WHERE NOT tgisinternal`),
  ].sort(
    (a, b) =>
      compare(a.table, b.table) ||
      (ORDER.get(a.kind) ?? 0) - (ORDER.get(b.kind) ?? 0) ||
      compare(a.name, b.name),
  );

  const tables = new Map<string, Row[]>();
  for (const row of rows) {
    tables.set(row.table, [...(tables.get(row.table) ?? []), row]);
  }
  const totals = KINDS.map(
    ([kind, label]) =>
      `| ${label} | ${rows.filter((row) => row.kind === kind).length} |`,
  );

  return [
    '# Ограничения базы данных',
    '',
    'Создаётся из базы после всех миграций и вручную не редактируется: интеграционный тест схемы (`test/integration/db-schema.int-spec.ts`) сверяет файл с базой. Обновить: `UPDATE_DOCS=1 npm run test:e2e -w backend -- db-schema`.',
    '',
    'Какие правила ТЗ закрывают ограничения — каталог инвариантов §5.4 [плана](TZ01_ARCHITECTURE_AND_PLAN.md) и [ADR-3](adr/0003-database-invariants.md). Понятный ответ API при нарушении — `src/platform/errors/constraint-errors.ts`. Права ролей базы на таблицы — `infra/db/grants.sql`. Первичные ключи и NOT NULL не перечислены: они видны в `schema.prisma`.',
    '',
    `Таблиц с ограничениями: ${tables.size}.`,
    '',
    '| Вид | Сколько |',
    '|---|---|',
    ...totals,
    '',
    ...[...tables.entries()].flatMap(([table, list]) => [
      `## ${table}`,
      '',
      '| Имя | Вид | Определение |',
      '|---|---|---|',
      ...list.map(
        (row) =>
          `| \`${row.name}\` | ${LABELS.get(row.kind) ?? row.kind} | \`${cell(shorten(row))}\` |`,
      ),
      '',
    ]),
  ].join('\n');
}
