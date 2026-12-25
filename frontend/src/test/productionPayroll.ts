import type {
  DirectionResponse,
  PayrollGroupTotalsResponse,
  PayrollMonthStateResponse,
  PayrollRecipientResponse,
  PayrollRegistryTotalsResponse,
  ProductionPayrollLineResponse,
  ProductionPayrollRunResponse,
} from '../shared/api/schema';

/** Ответы расчёта Production для тестов. Люди, проекты и суммы вымышленные. */
type Line = ProductionPayrollLineResponse;

const SUMS = {
  salary: '0.00',
  projectRate: '0.00',
  pieces: '0.00',
  commission: '0.00',
  adjustments: '0.00',
  variable: '0.00',
  total: '0.00',
  calculated: 0,
  needsClarification: 0,
  awaitingEvent: 0,
  notApplicable: 0,
  diverging: 0,
};
export const PRODUCTION_DIRECTION = {
  id: 'd-production',
  name: 'Qaitadan',
  adwavePay: false,
  isActive: true,
} as DirectionResponse;

export const runOf = (
  fields: Partial<ProductionPayrollRunResponse> = {},
): ProductionPayrollRunResponse => ({
  id: 'run-1',
  directionId: 'd-production',
  month: '2026-12-01',
  versionNo: 1,
  status: 'ACTIVE',
  trigger: 'MANUAL',
  formulaVersion: 'production-3.2.0',
  rulesVersionId: null,
  recipientCount: 2,
  issueCount: 1,
  awaitingCount: 0,
  actorName: 'Финансист',
  createdAt: '2026-12-20T08:00:00.000Z',
  refreshedAt: '2026-12-20T08:00:00.000Z',
  supersededAt: null,
  ...fields,
});

export const monthOfRun = (
  run: ProductionPayrollRunResponse | null,
  fields: Partial<PayrollMonthStateResponse> = {},
): PayrollMonthStateResponse => ({
  directionId: 'd-production',
  month: '2026-12-01',
  state: run ? 'CURRENT' : 'NOT_CALCULATED',
  periodStatus: 'OPEN',
  statementStatus: null,
  isMonthOpen: true,
  run,
  pendingChanges: 0,
  errorCode: null,
  nextAttemptAt: null,
  canCalculate: true,
  canAdjust: true,
  changes: [],
  ...fields,
});

export const recipientOf = (
  fields: Partial<PayrollRecipientResponse> = {},
): PayrollRecipientResponse => ({
  ...SUMS,
  employeeId: 'e-editor',
  employeeName: 'Монтажёр Первый',
  recipientType: 'EMPLOYEE',
  isSalaryShared: false,
  isComplete: true,
  previousTotal: null,
  change: null,
  ...fields,
});

const groupOf = (
  recipientType: PayrollGroupTotalsResponse['recipientType'],
  rows: readonly PayrollRecipientResponse[],
): PayrollGroupTotalsResponse => {
  const own = rows.filter((row) => row.recipientType === recipientType);
  return {
    ...SUMS,
    ...own[0],
    recipientType,
    recipientCount: own.length,
  };
};
/** Итоги выборки, где не больше одного сотрудника и одного партнёра. */
export const totalsOf = (
  rows: readonly PayrollRecipientResponse[],
  fields: Partial<PayrollRegistryTotalsResponse> = {},
): PayrollRegistryTotalsResponse => ({
  runId: 'run-1',
  month: '2026-12-01',
  versionNo: 1,
  isCurrent: true,
  isComplete: rows.every((row) => row.isComplete),
  employees: groupOf('EMPLOYEE', rows),
  partners: groupOf('PARTNER', rows),
  total: '0.00',
  previousTotal: null,
  change: null,
  excluded: 0,
  needsClarification: 0,
  awaitingEvent: 0,
  notApplicable: 0,
  diverging: 0,
  ...fields,
});

const BASIS: Line['basis'] = {
  formula: 'rate × workingDays / wholeDays × percent / 100',
  scheme: 'PER_PROJECT',
  rate: '80000.00',
  rateBasis: 'CONTRACT_PERIOD',
  currency: 'KZT',
  amountInCurrency: null,
  fxRate: null,
  fxRateDate: null,
  quantity: null,
  period: { from: '2026-12-01', to: '2026-12-31' },
  part: { from: '2026-12-01', to: '2026-12-31' },
  workingDays: 23,
  wholeDays: 23,
  months: [],
  carryover: null,
  percent: null,
  volumes: [],
  acceptedOn: null,
  unitNo: null,
  durationSeconds: null,
  salaryParts: [],
  enteredAmount: null,
  commission: null,
  adjustment: null,
  candidateTermIds: [],
};

/** Строка расчёта; по умолчанию — ставка за проект целиком. */
export const lineOf = ({
  basis,
  ...fields
}: Partial<Omit<Line, 'basis'>> & {
  basis?: Partial<Line['basis']>;
} = {}): Line => ({
  key: 'project:a-1:p-1:2026-12-01:2026-12',
  kind: 'PROJECT_RATE',
  state: 'CALCULATED',
  amount: '80000.00',
  gaps: [],
  accrualId: 'accrual-1',
  accrualStatus: 'DRAFT',
  accrualVersion: 1,
  isProtected: false,
  diverges: false,
  calculatedAmount: null,
  divergence: null,
  recipient: { id: 'e-editor', name: 'Монтажёр Первый', type: 'EMPLOYEE' },
  project: { id: 'project-1', name: 'ПР-01' },
  period: { id: 'p-1', startsOn: '2026-12-01', endsOn: '2026-12-31' },
  assignment: {
    id: 'a-1',
    roleName: 'Монтажёр',
    validFrom: '2026-12-01',
    validTo: null,
  },
  term: {
    id: 'term-1',
    version: 2,
    validFrom: '2026-11-01',
    scheme: 'PER_PROJECT',
  },
  task: null,
  previous: null,
  change: null,
  links: { projectId: null, taskId: null, termsEmployeeId: null },
  ...fields,
  basis: { ...BASIS, ...basis },
});
