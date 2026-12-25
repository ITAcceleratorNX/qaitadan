import type { PaymentTermResponse } from '../shared/api/schema';
import { employeeFixture } from './employee';

/** Без правил ставки: у оклада и сдельной оплаты их нет. */
export const NO_PAY_RULES = {
  rateBasis: null,
  payPercentSource: null,
  overLimitRule: null,
  commissionPercent: null,
  commissionBase: null,
  commissionEvent: null,
  commissionOnProlongation: null,
  tierBasis: 'VOLUME',
} as const;
/** Ставка за договорный период без процента. */
export const USUAL_RATE = {
  ...NO_PAY_RULES,
  rateBasis: 'CONTRACT_PERIOD',
  payPercentSource: 'NOT_APPLIED',
} as const;

/** Оклад «250 000 ₸ в месяц» сотрудника employeeFixture(); поля теста — поверх. */
export function termFixture(
  overrides: Partial<PaymentTermResponse> = {},
): PaymentTermResponse {
  return {
    id: 'term-1',
    employeeId: employeeFixture().id,
    assignmentId: null,
    specialization: null,
    direction: null,
    baseRateCardId: null,
    plannedProjectsPerPerson: null,
    reason: 'Согласован оклад',
    version: 1,
    createdById: 'u-1',
    createdByName: 'Опер. директор',
    scheme: 'FIXED',
    fixedAmount: '250000.00',
    perProjectAmount: null,
    unitRate: null,
    ...NO_PAY_RULES,
    workUnit: null,
    tierUnit: null,
    tiers: [],
    currency: 'KZT',
    validFrom: '2026-01-01',
    validTo: null,
    comment: null,
    createdAt: '2026-01-01T10:00:00Z',
    updatedAt: '2026-01-01T10:00:00Z',
    ...overrides,
  };
}
