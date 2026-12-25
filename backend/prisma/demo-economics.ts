import { PaymentScheme, type PrismaClient } from '@prisma/client';
import { resolvePayRules } from '../src/modules/directory/domain/pay-rules';

/**
 * Демо для калькулятора проекта: базовые ставки ролей и финансовый профиль из контрольного
 * примера ТЗ (лист «Юнит-экономика»). Ставки — контрольные данные, а не тарифы агентства;
 * административные расходы — одной обезличенной строкой, без окладов сотрудников.
 * Как и весь seed, только создаёт недостающее.
 */
const FROM = new Date('2026-01-01T00:00:00Z');
const REASON = 'Демо: контрольный пример ТЗ «Калькулятор проекта»';

interface DemoRate {
  readonly role: string;
  readonly scheme: PaymentScheme;
  readonly baseSalary?: string;
  readonly plannedProjectsPerPerson?: number;
  readonly ratePerProject?: string;
}
const RATES: readonly DemoRate[] = [
  {
    role: 'OPERATIONS_MARKETER',
    scheme: 'PER_PROJECT',
    ratePerProject: '400000',
  },
  { role: 'TARGETOLOGIST', scheme: 'PER_PROJECT', ratePerProject: '100000' },
  {
    role: 'VIDEOGRAPHER',
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '400000',
    plannedProjectsPerPerson: 10,
    ratePerProject: '0',
  },
  {
    role: 'DESIGNER',
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '400000',
    plannedProjectsPerPerson: 10,
    ratePerProject: '0',
  },
  {
    role: 'VIDEO_EDITOR',
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '300000',
    plannedProjectsPerPerson: 10,
    ratePerProject: '70000',
  },
  {
    role: 'SMM',
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '250000',
    plannedProjectsPerPerson: 4,
    ratePerProject: '60000',
  },
];

export async function ensureDemoEconomics(
  prisma: PrismaClient,
  approverId: string,
): Promise<void> {
  if ((await prisma.financialParameterSet.count()) === 0) {
    // Строки расходов можно добавить только в черновик, затем профиль активируется.
    const draft = await prisma.financialParameterSet.create({
      data: {
        name: 'Демо-профиль агентства',
        versionNo: 1,
        effectiveFrom: FROM,
        plannedProjectsCount: 5,
        avgAgencyCheck: '2560000',
        taxRate: '0.03',
        createdById: approverId,
        adminItems: {
          create: {
            name: 'Административные расходы (демо)',
            category: 'Демо',
            monthlyAmount: '4400000',
          },
        },
      },
    });
    await prisma.financialParameterSet.update({
      where: { id: draft.id },
      data: { status: 'ACTIVE', approvedById: approverId, approvedAt: FROM },
    });
  }
  for (const { role, ...rate } of RATES) {
    const projectRole = await prisma.projectRole.findUnique({
      where: { code: role },
      select: { id: true, rateCards: { select: { id: true }, take: 1 } },
    });
    if (!projectRole || projectRole.rateCards.length > 0) continue;
    await prisma.roleRateCard.create({
      data: {
        ...resolvePayRules(rate.scheme, {}),
        ...rate,
        projectRoleId: projectRole.id,
        validFrom: FROM,
        reason: REASON,
        createdById: approverId,
      },
    });
  }
}
