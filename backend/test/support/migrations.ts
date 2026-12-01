import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BACKEND_ROOT, runPrisma } from './prisma-cli';

const PRISMA_DIR = join(BACKEND_ROOT, 'prisma');

/**
 * Применяет миграции настоящей командой `prisma migrate deploy`.
 * before — остановиться перед миграцией, имя которой оканчивается на это значение.
 */
export function applyMigrations(
  databaseUrl: string,
  options: { readonly before?: string } = {},
): void {
  const migrations = readdirSync(join(PRISMA_DIR, 'migrations'), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const { before } = options;
  const end = before
    ? migrations.findIndex((name) => name.endsWith(before))
    : migrations.length;
  if (end < 0) throw new Error(`Migration *${String(before)} not found`);

  const dir = mkdtempSync(join(tmpdir(), 'qaitadan-migrations-'));
  try {
    cpSync(join(PRISMA_DIR, 'schema.prisma'), join(dir, 'schema.prisma'));
    for (const name of ['migration_lock.toml', ...migrations.slice(0, end)]) {
      cpSync(
        join(PRISMA_DIR, 'migrations', name),
        join(dir, 'migrations', name),
        { recursive: true },
      );
    }
    const schema = join(dir, 'schema.prisma');
    runPrisma(databaseUrl, 'migrate', 'deploy', '--schema', schema);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
