import type {
  ProductionStatementLineResponse,
  ProductionStatementMonthResponse,
  ProductionStatementRecipientResponse,
  ProductionStatementResponse,
  ProductionStatementSelectionResponse,
} from '../shared/api/schema';
import { lineOf, runOf } from './productionPayroll';

/** Ответы ведомостей Production для тестов. Люди, проекты и суммы вымышленные. */
type Statement = ProductionStatementResponse;
type Recipient = ProductionStatementRecipientResponse;
type Group = ProductionStatementSelectionResponse['employees'];

const RUN = { id: 'run-1', versionNo: 3 };
const NOTHING = {
  recipientCount: 0,
  accrued: '0.00',
  incoming: '0.00',
  payable: '0.00',
  future: '0.00',
};

/** Ведомость ТЗ 3.3 §7: сотрудникам 420 000 ₸, партнёру 40 000 ₸, остаток 36 000 ₸. */
export const statementOf = ({
  totals,
  ...fields
}: Partial<Omit<Statement, 'totals'>> & {
  totals?: Partial<Statement['totals']>;
} = {}): Statement => ({
  id: 'st-1',
  directionId: 'd-production',
  directionName: 'Qaitadan',
  month: '2026-12-01',
  status: 'DRAFT',
  revision: 1,
  version: 4,
  run: RUN,
  composedAt: '2026-12-20T09:00:00.000Z',
  composedByName: 'Финансист',
  totals: {
    employees: {
      recipientCount: 2,
      accrued: '400000.00',
      incoming: '20000.00',
      payable: '420000.00',
      future: '36000.00',
    },
    partners: {
      ...NOTHING,
      recipientCount: 1,
      accrued: '40000.00',
      payable: '40000.00',
    },
    issueCount: 0,
    undecidedCount: 0,
    awaitingCount: 0,
    separateCount: 0,
    ...totals,
  },
  isCurrent: true,
  update: null,
  blockers: [],
  discrepancies: { count: 0, unresolvedCount: 0, difference: '0.00' },
  mismatches: [],
  isMonthOver: true,
  allowedActions: ['REFRESH', 'SUBMIT', 'EXPORT'],
  isSelfApprovalForbidden: false,
  approvedByName: null,
  approvedAt: null,
  closedByName: null,
  closedAt: null,
  updatedAt: '2026-12-20T09:00:00.000Z',
  ...fields,
});

export const statementMonthOf = (
  statement: Statement | null,
  fields: Partial<ProductionStatementMonthResponse> = {},
): ProductionStatementMonthResponse => ({
  directionId: 'd-production',
  month: '2026-12-01',
  periodStatus: 'OPEN',
  run: runOf(RUN),
  canForm: statement === null,
  statement,
  ...fields,
});

const COMPONENTS = {
  accrued: '0.00',
  incoming: '0.00',
  payable: '0.00',
  future: '0.00',
  salary: '0.00',
  projectRate: '0.00',
  pieces: '0.00',
  commission: '0.00',
  adjustments: '0.00',
  issueCount: 0,
  awaitingCount: 0,
  separateCount: 0,
};

export const statementRecipientOf = (
  fields: Partial<Recipient> = {},
): Recipient => ({
  ...COMPONENTS,
  employeeId: 'e-editor',
  employeeName: 'Монтажёр Первый',
  recipientType: 'EMPLOYEE',
  ...fields,
});

const groupOf = (
  recipientType: Group['recipientType'],
  rows: readonly Recipient[],
): Group => {
  const own = rows.filter((row) => row.recipientType === recipientType);
  return {
    ...COMPONENTS,
    ...own[0],
    recipientType,
    recipientCount: own.length,
  };
};
/** Итоги отбора, где не больше одного сотрудника и одного партнёра. */
export const selectionOf = (
  rows: readonly Recipient[],
): ProductionStatementSelectionResponse => ({
  employees: groupOf('EMPLOYEE', rows),
  partners: groupOf('PARTNER', rows),
});

/** Строка ведомости; по умолчанию — ставка за проект этого месяца. */
export const statementLineOf = ({
  section = 'CURRENT',
  workMonth = '2026-12-01',
  salaryDirection = null,
  carryover = null,
  ...fields
}: Parameters<typeof lineOf>[0] &
  Partial<
    Pick<
      ProductionStatementLineResponse,
      'section' | 'workMonth' | 'salaryDirection' | 'carryover'
    >
  > = {}): ProductionStatementLineResponse => {
  const {
    key,
    kind,
    state,
    amount,
    gaps,
    accrualId,
    accrualStatus,
    accrualVersion,
    recipient,
    project,
    period,
    assignment,
    term,
    task,
    links,
    basis,
  } = lineOf(fields);
  return {
    key,
    kind,
    state,
    amount,
    gaps,
    accrualId,
    accrualStatus,
    accrualVersion,
    recipient,
    project,
    period,
    assignment,
    term,
    task,
    links,
    basis,
    section,
    workMonth,
    salaryDirection,
    carryover,
  };
};
