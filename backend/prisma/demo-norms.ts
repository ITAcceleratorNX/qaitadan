import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Демо нормативов загрузки (ТЗ №3): базовые по специализации и направлению и личные
 * у нескольких сотрудников, чтобы в карточке были видны все источники применимого значения.
 * Значения — пример для стенда, а не нормы агентства. Как и весь seed, только создаёт
 * недостающее: если нормативы уже есть, ничего не меняет.
 */
const FROM = new Date('2026-01-01T00:00:00Z');

type Subject = {
  readonly specialization: string;
  readonly direction?: string;
  readonly employee?: string;
};
type Value =
  | { readonly value: string }
  | { readonly minValue: string; readonly maxValue: string }
  | { readonly comment: string };
type Measure =
  | { readonly metric: 'MAX_ACTIVE_PROJECTS' }
  | { readonly metric: 'UNITS_PER_MONTH'; readonly workUnit: string };
type DemoNorm = Subject & Measure & Value;

const NORMS: readonly DemoNorm[] = [
  // Базовые: общий по специализации и уточнённый по направлению
  {
    specialization: 'SMM',
    metric: 'MAX_ACTIVE_PROJECTS',
    minValue: '4',
    maxValue: '6',
  },
  {
    specialization: 'SMM',
    direction: 'QAITADAN',
    metric: 'UNITS_PER_MONTH',
    workUnit: 'POST',
    value: '60',
  },
  { specialization: 'Монтажёр', metric: 'MAX_ACTIVE_PROJECTS', value: '8' },
  {
    specialization: 'Монтажёр',
    direction: 'QAITADAN',
    metric: 'UNITS_PER_MONTH',
    workUnit: 'VIDEO',
    minValue: '20',
    maxValue: '30',
  },
  { specialization: 'Таргетолог', metric: 'MAX_ACTIVE_PROJECTS', value: '10' },
  {
    specialization: 'Таргетолог',
    direction: 'ADWAVE',
    metric: 'UNITS_PER_MONTH',
    workUnit: 'AD_CAMPAIGN',
    value: '12',
  },
  {
    specialization: 'Видеограф',
    metric: 'MAX_ACTIVE_PROJECTS',
    comment: 'Демо: зависит от графика съёмок, согласуется с тимлидом',
  },
  // Личные: по направлению и общий — переопределяют базовые
  {
    employee: 'Тимур Касымов',
    specialization: 'SMM',
    direction: 'QAITADAN',
    metric: 'MAX_ACTIVE_PROJECTS',
    value: '5',
  },
  {
    employee: 'Самал Ержанова',
    specialization: 'Монтажёр',
    metric: 'MAX_ACTIVE_PROJECTS',
    value: '6',
  },
  {
    employee: 'Данияр Абенов',
    specialization: 'Таргетолог',
    metric: 'MAX_ACTIVE_PROJECTS',
    value: '8',
  },
];

async function idOf(
  find: Promise<{ id: string } | null>,
  what: string,
): Promise<string> {
  const found = await find;
  if (!found) throw new Error(`Demo norms: ${what} not found`);
  return found.id;
}

export async function ensureDemoNorms(
  prisma: PrismaClient,
  createdById: string,
): Promise<void> {
  if ((await prisma.capacityNorm.count()) > 0) return;
  for (const norm of NORMS) {
    const { specialization, direction, employee, metric } = norm;
    const data: Prisma.CapacityNormUncheckedCreateInput = {
      metric,
      validFrom: FROM,
      createdById,
      specializationId: await idOf(
        prisma.specialization.findUnique({ where: { name: specialization } }),
        `specialization ${specialization}`,
      ),
      directionId: direction
        ? await idOf(
            prisma.direction.findUnique({ where: { code: direction } }),
            `direction ${direction}`,
          )
        : null,
      employeeId: employee
        ? await idOf(
            prisma.employee.findFirst({ where: { fullName: employee } }),
            `employee ${employee}`,
          )
        : null,
      ...('workUnit' in norm
        ? {
            workUnitId: await idOf(
              prisma.workUnit.findUnique({ where: { code: norm.workUnit } }),
              `work unit ${norm.workUnit}`,
            ),
            periodCount: 1,
            periodUnit: 'MONTH' as const,
          }
        : {}),
      ...('value' in norm ? { value: norm.value } : {}),
      ...('minValue' in norm
        ? { minValue: norm.minValue, maxValue: norm.maxValue }
        : {}),
      ...('comment' in norm ? { comment: norm.comment } : {}),
    };
    await prisma.capacityNorm.create({ data });
  }
}
