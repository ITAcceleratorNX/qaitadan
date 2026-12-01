import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export const BACKEND_ROOT = join(__dirname, '..', '..');
const DB_SCRIPTS = join(BACKEND_ROOT, '..', 'infra', 'db');

/** Настоящая команда Prisma, как при выкатке; при ошибке бросает исключение с её выводом. */
export function runPrisma(databaseUrl: string, ...args: string[]): void {
  execFileSync('npx', ['prisma', ...args], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}

/** Скрипт из infra/db: роли или права. */
export function executeDbScript(
  databaseUrl: string,
  name: 'roles.sql' | 'grants.sql',
): void {
  const file = join(DB_SCRIPTS, name);
  runPrisma(databaseUrl, 'db', 'execute', '--file', file, '--url', databaseUrl);
}
