import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BACKEND_ROOT = join(__dirname, '..', '..');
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
    execFileSync(
      'npx',
      ['prisma', 'migrate', 'deploy', '--schema', join(dir, 'schema.prisma')],
      {
        cwd: BACKEND_ROOT,
        env: { ...process.env, DATABASE_URL: databaseUrl },
        stdio: 'pipe',
      },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
