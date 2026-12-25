import type { Prisma } from '@prisma/client';
import { utcToBusinessDate as day } from '../../../../platform/time/business-date';
import type {
  StatementGroup,
  StatementRecipient,
  StatementRegistryLine,
  StatementSums,
} from '../../application/payroll-statement/statement-registry';
import type { BreakdownDetails } from '../../domain/accruals/accrual-line';
import {
  LINE_INCLUDE,
  presentRefs,
  type Task,
} from '../production-payroll/payroll-registry.presenter';

type Money = Prisma.Decimal;
interface SumsRow {
  is_partner: boolean;
  salary: Money;
  project_rate: Money;
  pieces: Money;
  commission: Money;
  adjustments: Money;
  accrued: Money;
  incoming: Money;
  payable: Money;
  future: Money;
  issue_count: number;
  awaiting_count: number;
  separate_count: number;
}
export interface StatementRecipientRow extends SumsRow {
  id: string;
  full_name: string;
}
export interface StatementGroupRow extends SumsRow {
  recipients: number;
}

export const STATEMENT_LINE_INCLUDE = {
  ...LINE_INCLUDE,
  salaryDirection: { select: { id: true, name: true } },
} as const satisfies Prisma.PayrollStatementLineInclude;
export type StatementLineRow = Prisma.PayrollStatementLineGetPayload<{
  include: typeof STATEMENT_LINE_INCLUDE;
}>;
export type CarryoverRow = Prisma.PayrollCarryoverGetPayload<object>;

const typeOf = ({ is_partner }: SumsRow) =>
  is_partner ? ('PARTNER' as const) : ('EMPLOYEE' as const);
const sums = (row: SumsRow): StatementSums => ({
  salary: row.salary.toFixed(2),
  projectRate: row.project_rate.toFixed(2),
  pieces: row.pieces.toFixed(2),
  commission: row.commission.toFixed(2),
  adjustments: row.adjustments.toFixed(2),
  accrued: row.accrued.toFixed(2),
  incoming: row.incoming.toFixed(2),
  payable: row.payable.toFixed(2),
  future: row.future.toFixed(2),
  issueCount: row.issue_count,
  awaitingCount: row.awaiting_count,
  separateCount: row.separate_count,
});

export const presentRecipient = (
  row: StatementRecipientRow,
): StatementRecipient => ({
  employeeId: row.id,
  employeeName: row.full_name,
  recipientType: typeOf(row),
  ...sums(row),
});
export const presentGroup = (row: StatementGroupRow): StatementGroup => ({
  recipientType: typeOf(row),
  recipientCount: row.recipients,
  ...sums(row),
});

export const presentStatementLine = (
  row: StatementLineRow,
  task: Task | undefined,
  carryover: CarryoverRow | undefined,
): StatementRegistryLine => ({
  key: row.lineKey,
  section: row.section,
  kind: row.kind,
  state: row.state,
  workMonth: day(row.workMonth),
  accrualId: row.accrualId,
  amount: row.amount?.toFixed(2) ?? null,
  gaps: row.gaps,
  details: row.details as unknown as BreakdownDetails,
  ...presentRefs(row),
  // Кем был получатель, когда ведомость собрали: категорию могли сменить позже
  recipient: {
    id: row.employee.id,
    name: row.employee.fullName,
    type: row.isPartner ? 'PARTNER' : 'EMPLOYEE',
  },
  task: task ?? null,
  salaryDirection: row.salaryDirection,
  carryover: carryover
    ? {
        statementId: carryover.statementId,
        sourceMonth: day(carryover.sourceMonth),
        targetMonth: day(carryover.targetMonth),
        amount: carryover.amount.toFixed(2),
        isAmountFixed: carryover.isAmountFixed,
      }
    : null,
});
