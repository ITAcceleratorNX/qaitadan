import type { AdwaveGrade } from '../../src/modules/finance/domain/adwave-scheme';
import {
  RECONCILIATION_RULES,
  type PeriodFacts,
  type RateTerms,
  type RateValue,
} from '../../src/modules/finance/domain/adwave-payroll';

/**
 * Контрольные параметры ноября 2026 года из ТЗ 2.2 §2. Только для тестов: в коде расчёта
 * этих чисел нет, ставки берутся из закреплённой версии условий.
 */
const set = (amount: string): RateValue => ({ state: 'SET', amount });
const percent = (value: string): RateValue => ({
  state: 'SET',
  percent: value,
});
const none: RateValue = { state: 'NEEDS_CLARIFICATION' };

const QUALITY_TIERS = [
  { lower: 0, upper: 6, percent: '0' },
  { lower: 7, upper: 9, percent: '50' },
  { lower: 10, upper: 12, percent: '70' },
  { lower: 13, upper: 15, percent: '100' },
];

const GRADE_VALUES: Record<AdwaveGrade, Record<string, RateValue>> = {
  JUNIOR: {
    FIXED: set('25000'),
    TIKTOK: none,
    RENEWAL: set('10000'),
    RENEWAL_LEFT: set('5000'),
    TEMP_RENEWAL: none,
    QUALITY_MAX: set('5000'),
    QUALITY_LEFT: set('2500'),
    THIRD_PERIOD: none,
    KPI_PERCENT: none,
  },
  MIDDLE: {
    FIXED: set('30000'),
    TIKTOK: set('5000'),
    RENEWAL: set('18000'),
    RENEWAL_LEFT: set('9000'),
    TEMP_RENEWAL: set('10000'),
    QUALITY_MAX: set('22000'),
    QUALITY_LEFT: set('11000'),
    THIRD_PERIOD: set('10000'),
    KPI_PERCENT: percent('5'),
  },
  SENIOR: {
    FIXED: set('35000'),
    TIKTOK: set('5000'),
    RENEWAL: set('18000'),
    RENEWAL_LEFT: set('9000'),
    TEMP_RENEWAL: set('10000'),
    QUALITY_MAX: set('30000'),
    QUALITY_LEFT: set('15000'),
    THIRD_PERIOD: set('10000'),
    KPI_PERCENT: percent('5'),
  },
};

export function targetologist(
  grade: AdwaveGrade,
  overrides: Record<string, RateValue> = {},
): RateTerms {
  return {
    roleCode: 'TARGETOLOGIST',
    grade,
    components: { ...GRADE_VALUES[grade], ...overrides },
    qualityTiers: QUALITY_TIERS,
    bonusStep: 3,
  };
}

export const TEAM_LEAD: RateTerms = {
  roleCode: 'TEAM_LEAD',
  grade: null,
  components: {
    FIXED: set('0'),
    TIKTOK: set('8000'),
    RENEWAL: set('15000'),
    RENEWAL_LEFT: set('7500'),
    TEMP_RENEWAL: set('10000'),
    QUALITY_MAX: set('20000'),
    QUALITY_LEFT: set('10000'),
    THIRD_PERIOD: set('20000'),
    KPI_PERCENT: percent('10'),
  },
  qualityTiers: [],
  bonusStep: 3,
};

export const SALARY_TIERS = [
  { lower: 1, upper: 7, amount: '250000' },
  { lower: 8, upper: 10, amount: '330000' },
  { lower: 11, upper: 15, amount: '430000' },
  { lower: 16, upper: null, amount: '500000' },
];

export const copywriter = (value: string): RateTerms => ({
  roleCode: 'COPYWRITER',
  grade: null,
  components: { PROJECT_PERCENT: percent(value) },
  qualityTiers: [],
  bonusStep: null,
});

export function period(overrides: Partial<PeriodFacts> = {}): PeriodFacts {
  return {
    periodId: 'p-1',
    projectId: 'project-1',
    clientId: 'client-1',
    startsOn: '2026-11-01',
    endsOn: '2026-11-30',
    serviceId: 'target',
    isTiktok: false,
    projectAmount: '300000',
    kpiAmount: null,
    isTemporary: false,
    churn: 'ACTIVE',
    isRefund: false,
    terminatedOn: null,
    suspendedOn: null,
    clientPeriodNo: 1,
    ...overrides,
  };
}

export const RULES = RECONCILIATION_RULES;
export const FULL_SCORE = [3, 3, 3, 3, 3];
export const CALCULATED_ON = '2026-12-01';
