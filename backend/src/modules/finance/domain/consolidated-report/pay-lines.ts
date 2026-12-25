import { MoneyDecimal } from '../../../../platform/money/money';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import {
  carryLines,
  type AccrualsSource,
  type CarryState,
} from '../adwave-report';
import type { SnapshotEmployee } from '../adwave-statement';
import type { ReportDirection } from './projects';

export const RECIPIENT_KINDS = ['EMPLOYEE', 'PARTNER'] as const;
export type RecipientKind = (typeof RECIPIENT_KINDS)[number];

/**
 * Раздел части месяца, как в ведомости Production (ADR-37 п. 2): в выплату входят CURRENT и
 * INCOMING; FUTURE, SEPARATE и UNDECIDED показаны справочно.
 */
export type PaySection =
  'CURRENT' | 'INCOMING' | 'FUTURE' | 'SEPARATE' | 'UNDECIDED';
export type PayComponent = 'SALARY' | 'VARIABLE' | 'ADJUSTMENT';

/** Одна исходная часть начисления: из ведомости, а до неё — из действующего расчёта. */
export interface PayLine {
  /** Ключ части в источнике: один и тот же на экране, в API и в Excel */
  readonly key: string;
  readonly directionId: string;
  readonly employeeId: string;
  readonly recipientType: RecipientKind;
  readonly section: PaySection;
  readonly component: PayComponent;
  /** Вид в источнике: ставка, сдельная работа, штраф, остаток прежнего реестра */
  readonly kind: string;
  readonly projectId: string | null;
  readonly projectName: string | null;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly roleName: string | null;
  readonly workMonth: BusinessDate;
  /** Точная сумма со знаком; null — рассчитать нельзя, причины в issues */
  readonly amount: string | null;
  readonly issues: readonly string[];
  /** Направление, которое учитывает оклад, — у раздела SEPARATE */
  readonly salaryDirectionId: string | null;
  /** Условия, по которым посчитан оклад или ставка */
  readonly paymentTermId: string | null;
  readonly accrualId: string | null;
  /** Перенос между месяцами и его исходная ведомость */
  readonly carry: {
    readonly sourceMonth: BusinessDate;
    readonly targetMonth: BusinessDate;
    readonly statementId: string | null;
    readonly state: CarryState;
  } | null;
}

/** Начисления одного направления за месяц. */
export interface PaySource {
  readonly direction: ReportDirection;
  /** Месяц рассчитан: отсутствие сотрудника — это «нет начислений», а не «неизвестно» */
  readonly calculated: boolean;
  readonly hasStatement: boolean;
  /** Ведомость утверждена или закрыта: суммы месяца закреплены */
  readonly locked: boolean;
  readonly lines: readonly PayLine[];
  /** Причины по сотруднику целиком, а не по одной части */
  readonly employeeIssues: ReadonlyMap<string, readonly string[]>;
}

export const isPaid = ({ section }: Pick<PayLine, 'section'>) =>
  section === 'CURRENT' || section === 'INCOMING';

/** Сумма частей не совпала с суммой ведомости: выравнивать нельзя, нужна проверка. */
export const STATEMENT_MISMATCH = 'STATEMENT_TOTAL_MISMATCH';
const CENT = '0.01';

/** Начисления AdWave из снимка ведомости или расчёта 2.2: части, оклад, поправки и остатки. */
export function adwavePaySource(
  source: AccrualsSource,
  direction: ReportDirection,
  options: {
    readonly calculated: boolean;
    readonly partners: ReadonlySet<string>;
  },
): PaySource {
  const issues = new Map<string, readonly string[]>();
  const lines = source.employees.flatMap((e) => {
    const own = employeeLines(source, e, direction.id, options.partners);
    const paid = own
      .filter(isPaid)
      .reduce((s, l) => s.plus(l.amount ?? 0), new MoneyDecimal(0));
    const known = new Set(e.items.flatMap((i) => i.issueCodes));
    const codes = [
      ...e.issueCodes.filter((code) => !known.has(code)),
      ...(paid.minus(e.preliminary).abs().gte(CENT)
        ? [STATEMENT_MISMATCH]
        : []),
    ];
    if (codes.length) issues.set(e.employeeId, [...new Set(codes)]);
    return own;
  });
  return {
    direction,
    calculated: options.calculated,
    hasStatement: source.hasStatement,
    locked: source.locked,
    lines,
    employeeIssues: issues,
  };
}

function employeeLines(
  source: AccrualsSource,
  e: SnapshotEmployee,
  directionId: string,
  partners: ReadonlySet<string>,
): PayLine[] {
  const { month } = source;
  const base = {
    directionId,
    employeeId: e.employeeId,
    recipientType: partners.has(e.employeeId)
      ? ('PARTNER' as const)
      : ('EMPLOYEE' as const),
    section: 'CURRENT' as PaySection,
    projectId: null,
    projectName: null,
    projectPeriodId: null,
    assignmentId: null,
    roleName: null,
    workMonth: month,
    issues: [],
    salaryDirectionId: null,
    paymentTermId: null,
    accrualId: null,
    carry: null,
  };
  const carried = carryLines(source, e);
  const carryOf = (periodId: string, assignmentId: string, of: BusinessDate) =>
    [...carried.incoming, ...carried.future].find(
      (c) =>
        c.periodId === periodId &&
        c.assignmentId === assignmentId &&
        c.targetMonth === of,
    );
  const lines: PayLine[] = [];
  for (const item of e.items) {
    const own = {
      ...base,
      component: 'VARIABLE' as const,
      kind: 'PART',
      projectId: item.projectId,
      projectName: item.projectName,
      projectPeriodId: item.periodId,
      assignmentId: item.assignmentId,
      roleName: item.roleName,
    };
    const id = `${item.periodId}/${item.assignmentId}`;
    const startedNow = firstDayOfMonth(item.periodStartsOn) === month;
    if (item.issueCodes.length)
      lines.push({
        ...own,
        key: `issue/${id}`,
        amount: null,
        issues: item.issueCodes,
      });
    item.parts.forEach((part, index) => {
      if (new MoneyDecimal(part.amount).isZero()) return;
      if (part.month < month || (part.month > month && !startedNow)) return;
      const carry = carryOf(item.periodId, item.assignmentId, part.month);
      lines.push({
        ...own,
        key: `part/${id}/${part.month}/${String(index)}`,
        section:
          part.month > month ? 'FUTURE' : startedNow ? 'CURRENT' : 'INCOMING',
        workMonth: part.month,
        amount: part.amount,
        carry: carry
          ? {
              sourceMonth: carry.sourceMonth,
              targetMonth: carry.targetMonth,
              statementId: carry.statementId,
              state: carry.state,
            }
          : null,
      });
    });
  }
  if (!new MoneyDecimal(e.salary).isZero())
    lines.push({
      ...base,
      key: `salary/${e.employeeId}/${month}`,
      component: 'SALARY',
      kind: 'SALARY',
      amount: e.salary,
    });
  if (e.openingBalance !== null && !new MoneyDecimal(e.openingBalance).isZero())
    lines.push({
      ...base,
      key: `opening/${e.employeeId}/${month}`,
      section: 'INCOMING',
      component: 'VARIABLE',
      kind: 'OPENING_BALANCE',
      amount: e.openingBalance,
    });
  const names = new Map(e.items.map((i) => [i.projectId, i.projectName]));
  for (const a of e.adjustmentRows) {
    if (a.targetMonth < month) continue;
    lines.push({
      ...base,
      key: `adjustment/${a.id}`,
      section: a.targetMonth > month ? 'FUTURE' : 'CURRENT',
      component: 'ADJUSTMENT',
      kind: a.kind,
      projectId: a.projectId,
      projectName: names.get(a.projectId ?? '') ?? null,
      workMonth: a.targetMonth,
      amount:
        a.kind === 'PENALTY'
          ? new MoneyDecimal(a.amount).neg().toFixed(2)
          : a.amount,
    });
  }
  return lines;
}
