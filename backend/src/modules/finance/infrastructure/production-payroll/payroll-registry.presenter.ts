import type { Prisma } from '@prisma/client';
import { utcToBusinessDate as day } from '../../../../platform/time/business-date';
import type {
  ComponentSums,
  RecipientRow,
  RecipientType,
  RegistryLine,
  RegistryTotals,
  StateCounts,
} from '../../application/production-payroll/payroll-registry';
import type { BreakdownDetails } from '../../domain/accruals/accrual-line';

interface SumsRow {
  is_partner: boolean;
  salary: Prisma.Decimal;
  project_rate: Prisma.Decimal;
  pieces: Prisma.Decimal;
  commission: Prisma.Decimal;
  adjustments: Prisma.Decimal;
  total: Prisma.Decimal;
  calculated: number;
  needs_clarification: number;
  awaiting_event: number;
  not_applicable: number;
  diverging: number;
}
export interface RecipientSqlRow extends SumsRow {
  id: string;
  full_name: string;
  is_salary_shared: boolean;
  previous_total: Prisma.Decimal | null;
}
export interface TotalsRow extends SumsRow {
  recipients: number;
}
export interface PreviousRow {
  lineKey: string;
  versionNo: number;
  state: RegistryLine['state'];
  amount: Prisma.Decimal | null;
}

export const LINE_INCLUDE = {
  employee: { select: { id: true, fullName: true, category: true } },
  project: { select: { id: true, name: true } },
  projectPeriod: { select: { id: true, startsOn: true, endsOn: true } },
  assignment: {
    select: {
      id: true,
      validFrom: true,
      validTo: true,
      projectRole: { select: { name: true } },
    },
  },
  paymentTerm: {
    select: { id: true, version: true, validFrom: true, scheme: true },
  },
  accrual: { select: { status: true, version: true } },
} as const satisfies Prisma.PayrollRunLineInclude;
export type LineRow = Prisma.PayrollRunLineGetPayload<{
  include: typeof LINE_INCLUDE;
}>;
export type Task = NonNullable<RegistryLine['task']>;

const typeOf = (isPartner: boolean): RecipientType =>
  isPartner ? 'PARTNER' : 'EMPLOYEE';
export const presentPerson = (person: LineRow['employee']) => ({
  id: person.id,
  name: person.fullName,
  type: typeOf(person.category === 'FREELANCER'),
});

const sums = (row: SumsRow): ComponentSums => ({
  salary: row.salary.toFixed(2),
  projectRate: row.project_rate.toFixed(2),
  pieces: row.pieces.toFixed(2),
  commission: row.commission.toFixed(2),
  adjustments: row.adjustments.toFixed(2),
  variable: row.total.minus(row.salary).toFixed(2),
  total: row.total.toFixed(2),
});
const counts = (row: SumsRow): StateCounts => ({
  calculated: row.calculated,
  needsClarification: row.needs_clarification,
  awaitingEvent: row.awaiting_event,
  notApplicable: row.not_applicable,
  diverging: row.diverging,
});

export const presentTotals = (row: TotalsRow): RegistryTotals => ({
  recipientType: typeOf(row.is_partner),
  recipientCount: row.recipients,
  ...sums(row),
  ...counts(row),
});

export const presentRecipient = (row: RecipientSqlRow): RecipientRow => ({
  employeeId: row.id,
  employeeName: row.full_name,
  recipientType: typeOf(row.is_partner),
  isSalaryShared: row.is_salary_shared,
  ...sums(row),
  ...counts(row),
  previousTotal: row.previous_total?.toFixed(2) ?? null,
  change: row.previous_total
    ? row.total.minus(row.previous_total).toFixed(2)
    : null,
});

/** Кому, за какой проект и по каким условиям: одинаково в расчёте и в ведомости. */
export const presentRefs = ({
  employee,
  project,
  projectPeriod,
  assignment,
  paymentTerm,
  accrual,
}: Pick<LineRow, keyof typeof LINE_INCLUDE>) => ({
  recipient: presentPerson(employee),
  project,
  period: projectPeriod && {
    id: projectPeriod.id,
    startsOn: day(projectPeriod.startsOn),
    endsOn: day(projectPeriod.endsOn),
  },
  assignment: assignment && {
    id: assignment.id,
    roleName: assignment.projectRole.name,
    validFrom: day(assignment.validFrom),
    validTo: assignment.validTo && day(assignment.validTo),
  },
  term: paymentTerm && {
    ...paymentTerm,
    validFrom: day(paymentTerm.validFrom),
  },
  accrualStatus: accrual?.status ?? null,
  accrualVersion: accrual?.version ?? null,
});

export function presentLine(
  row: LineRow,
  task: Task | undefined,
  previous: PreviousRow | undefined,
): RegistryLine {
  return {
    key: row.lineKey,
    kind: row.kind,
    state: row.state,
    accrualId: row.accrualId,
    amount: row.amount?.toFixed(2) ?? null,
    gaps: row.gaps,
    details: row.details as unknown as BreakdownDetails,
    isProtected: row.isProtected,
    diverges: row.diverges,
    calculatedAmount: row.calculatedAmount?.toFixed(2) ?? null,
    ...presentRefs(row),
    task: task ?? null,
    previous: previous
      ? {
          versionNo: previous.versionNo,
          state: previous.state,
          amount: previous.amount?.toFixed(2) ?? null,
        }
      : null,
  };
}
