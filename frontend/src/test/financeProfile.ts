import type { FinancialParametersResponse as Profile } from '../shared/api/schema';

/** Синтетический профиль из ТЗ: 5 × 2 560 000 = 12 800 000 ₸; поля теста — поверх. */
export function profileFixture(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'profile-1',
    name: 'Профиль 2026',
    directionId: null,
    versionNo: 1,
    version: 2,
    status: 'ACTIVE',
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    plannedProjectsCount: 5,
    avgAgencyCheck: '2560000.00',
    taxRate: '0.030000',
    currency: 'KZT',
    plannedRevenue: '12800000.00',
    monthlyAdminExpenses: '4400000.00',
    reason: 'Бюджет 2026',
    createdById: 'u-1',
    createdByName: 'Финансист',
    createdAt: '2025-12-20T10:00:00Z',
    approvedById: 'u-2',
    approvedAt: '2025-12-21T10:00:00Z',
    ...overrides,
  };
}
