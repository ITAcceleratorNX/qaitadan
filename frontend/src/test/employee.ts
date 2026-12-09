import type { EmployeeResponse } from '../shared/api/schema';

/** Полная карточка сотрудника, как её отдаёт backend; поля теста — поверх. */
export function employeeFixture(
  overrides: Partial<EmployeeResponse> = {},
): EmployeeResponse {
  return {
    id: '7d3b1f0e-2a4c-4f5b-9c1d-0e8f6a2b3c4d',
    fullName: 'Айгерим Тестова',
    category: 'STAFF',
    isProjectPerformer: true,
    isOrganization: false,
    position: null,
    email: null,
    phone: null,
    notes: null,
    consent: null,
    account: null,
    managerUser: null,
    specializations: [],
    directions: [],
    isActive: true,
    anonymizedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00Z',
    updatedAt: '2026-01-02T10:00:00Z',
    ...overrides,
  };
}
