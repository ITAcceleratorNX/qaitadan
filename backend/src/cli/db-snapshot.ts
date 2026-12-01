import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { takeSnapshot } from './database-snapshot';

/**
 * Снимок базы ДО миграции (§8.3 плана, шаг 3). Только чтение.
 *
 *   npm run db:snapshot -w backend -- --out before.json
 *   node dist/cli/db-snapshot.js --out before.json
 */
async function main(): Promise<void> {
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  if (!values.out) {
    throw new Error('Usage: db-snapshot --out <file.json>');
  }

  const prisma = new PrismaClient();
  try {
    const snapshot = await takeSnapshot(prisma);
    // wx: не перезаписываем существующий файл — это может быть единственный снимок «до»
    writeFileSync(values.out, `${JSON.stringify(snapshot, null, 2)}\n`, {
      flag: 'wx',
    });
    console.log(
      `Snapshot of "${snapshot.database}" saved to ${values.out}: ${Object.keys(snapshot.tables).length} tables`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
