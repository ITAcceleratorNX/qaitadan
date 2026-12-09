import type { CapacityNormResponse } from '../shared/api/schema';

export const QAITADAN = {
  id: 'dir-q',
  code: 'QAITADAN',
  name: 'Qaitadan',
  color: '#123456',
};
export const ADWAVE = {
  id: 'dir-a',
  code: 'ADWAVE',
  name: 'Adwave',
  color: '#654321',
};
export const REELS = { id: 'unit-reels', code: 'REELS', name: 'Рилс' };

/** Общий норматив SMM «30 Рилс в месяц на сотрудника»; поля теста — поверх. */
export const normFixture = (
  overrides: Partial<CapacityNormResponse> = {},
): CapacityNormResponse => ({
  id: 'norm-base',
  specialization: { id: 's-1', name: 'SMM' },
  projectRole: null,
  employee: null,
  direction: null,
  level: null,
  context: 'EMPLOYEE',
  metric: 'WORK_UNITS',
  workUnit: REELS,
  periodCount: 1,
  periodUnit: 'MONTH',
  value: '30',
  minValue: null,
  maxValue: null,
  comment: null,
  validFrom: '2026-01-01',
  validTo: null,
  isActive: true,
  version: 1,
  createdById: null,
  createdByName: null,
  createdAt: '2026-01-01T10:00:00Z',
  ...overrides,
});
