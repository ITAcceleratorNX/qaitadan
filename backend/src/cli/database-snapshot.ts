import { Prisma, type PrismaClient } from '@prisma/client';

/**
 * Снимок содержимого базы для сверки до и после миграции (§8.3 плана):
 * количество строк каждой таблицы и точные суммы её numeric-колонок (деньги, объёмы).
 * Персональных данных и строк таблиц в снимке нет.
 */
export interface TableSnapshot {
  readonly rows: number;
  /** Сумма numeric-колонки строкой, без потери точности. */
  readonly sums: Readonly<Record<string, string>>;
}

export interface DatabaseSnapshot {
  readonly takenAt: string;
  readonly database: string;
  readonly tables: Readonly<Record<string, TableSnapshot>>;
}

export interface SnapshotComparison {
  /** Данные потеряны или изменились — миграцию нельзя считать успешной. */
  readonly problems: readonly string[];
  /** Ожидаемые при расширении схемы изменения: новые таблицы, строки, колонки. */
  readonly notes: readonly string[];
}

const SNAPSHOT_TIMEOUT_MS = 10 * 60 * 1000;

function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

async function snapshotTable(
  tx: Prisma.TransactionClient,
  table: string,
  numericColumns: readonly string[],
): Promise<TableSnapshot> {
  const sums = numericColumns
    .map((column, index) => {
      const id = quoteIdentifier(column);
      return `, coalesce(sum(${id}), 0)::text AS sum_${index}`;
    })
    .join('');
  // Имена таблиц и колонок берутся из каталога БД и экранируются
  const [row] = await tx.$queryRawUnsafe<Record<string, string>[]>(
    `SELECT count(*)::text AS row_count${sums} FROM ${quoteIdentifier(table)}`,
  );
  return {
    rows: Number(row?.row_count ?? 0),
    sums: Object.fromEntries(
      numericColumns.map((column, index) => [
        column,
        row?.[`sum_${index}`] ?? '0',
      ]),
    ),
  };
}

/** Все таблицы читаются в одной транзакции REPEATABLE READ: снимок согласован во времени. */
export function takeSnapshot(prisma: PrismaClient): Promise<DatabaseSnapshot> {
  return prisma.$transaction(
    async (tx) => {
      const [info] = await tx.$queryRaw<
        { database: string }[]
      >`SELECT current_database()::text AS database`;
      const tables = await tx.$queryRaw<
        { name: string; numeric_columns: string[] }[]
      >`
        SELECT t.table_name::text AS name,
               coalesce(
                 array_agg(c.column_name::text ORDER BY c.column_name)
                   FILTER (WHERE c.data_type = 'numeric'),
                 '{}'
               ) AS numeric_columns
        FROM information_schema.tables t
        JOIN information_schema.columns c
          ON c.table_schema = t.table_schema AND c.table_name = t.table_name
        WHERE t.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND t.table_name <> '_prisma_migrations'
        GROUP BY t.table_name
        ORDER BY t.table_name`;

      const snapshots: Record<string, TableSnapshot> = {};
      for (const { name, numeric_columns } of tables) {
        snapshots[name] = await snapshotTable(tx, name, numeric_columns);
      }
      return {
        takenAt: new Date().toISOString(),
        database: info?.database ?? 'unknown',
        tables: snapshots,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: SNAPSHOT_TIMEOUT_MS,
    },
  );
}

function compareTable(
  label: string,
  before: TableSnapshot,
  after: TableSnapshot,
): SnapshotComparison {
  const problems: string[] = [];
  const notes: string[] = [];
  const added = after.rows - before.rows;

  if (added < 0) {
    problems.push(`${label}: lost ${-added} row(s)`);
  } else if (added > 0) {
    notes.push(`${label}: ${added} new row(s)`);
  }

  for (const [column, sumBefore] of Object.entries(before.sums)) {
    const sumAfter = after.sums[column];
    if (sumAfter === undefined) {
      problems.push(`${label}.${column}: numeric column is missing`);
    } else if (!new Prisma.Decimal(sumBefore).equals(sumAfter)) {
      const message = `${label}.${column}: sum ${sumBefore} -> ${sumAfter}`;
      // Новые строки законно увеличивают сумму; без новых строк это изменение данных
      (added > 0 ? notes : problems).push(message);
    }
  }
  return { problems, notes };
}

/**
 * Сравнивает снимки. renamed — явные переименования таблиц (старое имя → новое),
 * например project_services → project_scope_items в миграции 9.
 */
export function compareSnapshots(
  before: DatabaseSnapshot,
  after: DatabaseSnapshot,
  renamed: Readonly<Record<string, string>> = {},
): SnapshotComparison {
  const problems: string[] = [];
  const notes: string[] = [];
  const matched = new Set<string>();

  for (const [table, beforeTable] of Object.entries(before.tables)) {
    const target = renamed[table] ?? table;
    const afterTable = after.tables[target];
    if (!afterTable) {
      problems.push(
        `${table}: table is missing (if it was renamed, pass --renamed ${table}=<new name>)`,
      );
      continue;
    }
    matched.add(target);
    const label = target === table ? table : `${table} -> ${target}`;
    const result = compareTable(label, beforeTable, afterTable);
    problems.push(...result.problems);
    notes.push(...result.notes);
  }

  for (const [table, { rows }] of Object.entries(after.tables)) {
    if (!matched.has(table)) {
      notes.push(`${table}: new table with ${rows} row(s)`);
    }
  }
  return { problems, notes };
}
