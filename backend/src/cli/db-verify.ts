import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import {
  type DatabaseSnapshot,
  compareSnapshots,
  takeSnapshot,
} from './database-snapshot';

/**
 * Сверка базы ПОСЛЕ миграции со снимком «до» (§8.3 плана, шаг 5). Только чтение.
 * Код выхода 1, если данные потеряны или изменились.
 *
 *   npm run db:verify -w backend -- --before before.json [--renamed old=new ...]
 *   node dist/cli/db-verify.js --before before.json
 */
function parseRenamed(values: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    values.map((value) => {
      const [from, to] = value.split('=');
      if (!from || !to) {
        throw new Error(`Invalid --renamed "${value}": expected old=new`);
      }
      return [from, to];
    }),
  );
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      before: { type: 'string' },
      renamed: { type: 'string', multiple: true, default: [] },
    },
  });
  if (!values.before) {
    throw new Error(
      'Usage: db-verify --before <file.json> [--renamed old=new ...]',
    );
  }

  const before = JSON.parse(
    readFileSync(values.before, 'utf8'),
  ) as DatabaseSnapshot;
  const prisma = new PrismaClient();
  try {
    const after = await takeSnapshot(prisma);
    const { problems, notes } = compareSnapshots(
      before,
      after,
      parseRenamed(values.renamed),
    );

    console.log(
      `Before: "${before.database}" at ${before.takenAt}; after: "${after.database}" at ${after.takenAt}`,
    );
    for (const note of notes) console.log(`  note     ${note}`);
    for (const problem of problems) console.log(`  PROBLEM  ${problem}`);
    console.log(
      problems.length === 0
        ? 'OK: no data was lost or changed'
        : `FAILED: ${problems.length} problem(s)`,
    );
    if (problems.length > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
