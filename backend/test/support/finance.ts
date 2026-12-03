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
  return { ...f, actorId, parameters };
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
