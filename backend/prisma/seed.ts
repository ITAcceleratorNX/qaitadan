import { PrismaClient } from '@prisma/client';
import { seedDemoData } from './demo-data';

/**
 * Точка входа `npx prisma db seed`. Только development и test (см. demo-guards.ts).
 * Пароли берутся из .env и никогда не печатаются.
 */
const prisma = new PrismaClient();

seedDemoData(prisma, process.env)
  .then((result) => {
    console.log('Seed complete (existing records were not changed):');
    console.log(`  users:   ${result.users.join(', ')}`);
    console.log('  passwords: ADMIN_PASSWORD and DEMO_PASSWORD from .env');
    console.log(`  service: ${result.service ?? '-'}`);
    console.log(`  package: ${result.package ?? '-'}`);
    console.log(`  project: ${result.project ?? '-'}`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
