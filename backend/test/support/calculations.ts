import type { PaymentScheme } from '@prisma/client';
import type { TestApp } from './app';
import { createService, createUser } from './factories';
import { dataOf, type ApiClient } from './http';
import { Role } from './roles';

/** Контрольный пример ТЗ калькулятора: ставки — контрольные данные, не тарифы. */
export const CONTROL_RATES: Record<
  string,
  {
    scheme: PaymentScheme;
    baseSalary?: string;
    plannedProjectsPerPerson?: number;
    ratePerProject?: string;
  }
> = {
  OPERATIONS_MARKETER: { scheme: 'PER_PROJECT', ratePerProject: '400000' },
  TARGETOLOGIST: { scheme: 'PER_PROJECT', ratePerProject: '100000' },
  VIDEOGRAPHER: {
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '400000',
    plannedProjectsPerPerson: 10,
    ratePerProject: '0',
  },
  DESIGNER: {
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '400000',
    plannedProjectsPerPerson: 10,
    ratePerProject: '0',
  },
  VIDEO_EDITOR: {
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '300000',
    plannedProjectsPerPerson: 10,
    ratePerProject: '70000',
  },
  SMM: {
    scheme: 'FIXED_PLUS_PER_PROJECT',
    baseSalary: '250000',
    plannedProjectsPerPerson: 4,
    ratePerProject: '60000',
  },
};
const FROM = new Date('2026-01-01T00:00:00Z');

/** Действующий профиль 5 × 2 560 000, налог 3%, адм. расходы 4 400 000 и ставки ролей. */
export async function calculationSetup(t: TestApp) {
  const roles = await t.prisma.projectRole.findMany({
    select: { id: true, code: true },
  });
  const roleId = Object.fromEntries(roles.map((r) => [r.code, r.id]));
  if ((await t.prisma.roleRateCard.count()) > 0) return { roleId };
  const ceo = await createUser(t.prisma, { roles: [Role.CEO] });
  const draft = await t.prisma.financialParameterSet.create({
    data: {
      name: 'Контрольный профиль',
      versionNo: 1,
      effectiveFrom: FROM,
      plannedProjectsCount: 5,
      avgAgencyCheck: '2560000',
      taxRate: '0.03',
      createdById: ceo.id,
      adminItems: {
        create: {
          name: 'Адм. расходы',
          category: 'Тест',
          monthlyAmount: '4400000',
        },
      },
    },
  });
  await t.prisma.financialParameterSet.update({
    where: { id: draft.id },
    data: { status: 'ACTIVE', approvedById: ceo.id, approvedAt: FROM },
  });
  for (const [code, rate] of Object.entries(CONTROL_RATES))
    await t.prisma.roleRateCard.create({
      data: {
        ...rate,
        projectRoleId: roleId[code],
        validFrom: FROM,
        reason: 'Контрольный пример',
      },
    });
  return { roleId };
}

/** Индивидуальное КП из расчёта, отправленное клиенту: без него на 1.6 не перейти. */
export async function sentIndividual(
  api: ApiClient,
  dealId: string,
  calculationId: string,
) {
  const proposal = dataOf<{ id: string }>(
    await api
      .post(`/deals/${dealId}/proposals/from-calculation`, {
        calculationId,
        kind: 'INDIVIDUAL',
      })
      .expect(201),
  );
  await api.post(`/proposals/${proposal.id}/send`, { version: 1 }).expect(200);
  return proposal;
}

/** Черновик с одной услугой и одним ресурсом, сразу зафиксированный. */
export async function fixedCalculation(
  t: TestApp,
  api: ApiClient,
  dealId: string,
) {
  const { roleId } = await calculationSetup(t);
  const service = await createService(t.prisma);
  const draft = dataOf<{ id: string; version: number }>(
    await api
      .post(`/deals/${dealId}/calculations`, {
        price: '1000000',
        services: [{ serviceId: service.id }],
        resources: [
          {
            projectRoleId: roleId.OPERATIONS_MARKETER,
            quantity: 1,
            participates: true,
          },
        ],
      })
      .expect(201),
  );
  return dataOf<{ id: string; status: string }>(
    await api
      .post(`/calculations/${draft.id}/fix`, { version: draft.version })
      .expect(200),
  );
}
