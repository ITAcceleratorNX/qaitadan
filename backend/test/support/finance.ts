import { Prisma, PrismaClient } from '@prisma/client';
import { createSnapshotProject } from './factories';
let sequence = 0;
export async function financeFixture(db: PrismaClient) {
  const f = await createSnapshotProject(db);
  const actorId = f.project.createdById;
  if (!actorId) throw new Error('No fixture actor');
  const parameters = await db.financialParameterSet.create({
    data: {
      name: 'Синтетический финансовый план',
      versionNo: ++sequence,
      effectiveFrom: new Date('2026-12-01'),
      plannedProjectsCount: 5,
      avgAgencyCheck: '2560000',
      taxRate: '0.03',
      createdById: actorId,
    },
  });
  await ensureAccrualPeriod(db);
  return { ...f, actorId, parameters };
}
/** Расчётный месяц начислений (ADR-29): строка начисления ссылается на него. */
export async function ensureAccrualPeriod(
  db: PrismaClient,
  month = '2026-12-01',
) {
  return db.accrualPeriod.upsert({
    where: { month: new Date(month) },
    create: { month: new Date(month) },
    update: {},
  });
}
export function accrualData(
  employeeId: string,
  createdById: string,
  overrides: Partial<Prisma.AccrualUncheckedCreateInput> = {},
) {
  return {
    employeeId,
    createdById,
    kind: 'MANUAL' as const,
    accrualMonth: new Date('2026-12-01'),
    amount: '123.45',
    currency: 'KZT',
    amountKzt: '123.45',
    idempotencyKey: `synthetic-${++sequence}`,
    comment: 'Синтетическое основание',
    ...overrides,
  };
}
