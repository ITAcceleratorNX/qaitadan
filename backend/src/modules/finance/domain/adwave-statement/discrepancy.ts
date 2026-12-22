import { MoneyDecimal } from '../../../../platform/money/money';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';

export interface ResultPart {
  readonly periodId: string;
  readonly projectId: string;
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly projectRoleId: string;
  readonly periodStartsOn: BusinessDate;
  readonly month: BusinessDate;
  readonly amount: string;
}

/** Результат месяца: сохранённый в защищённой ведомости или посчитанный по новым данным. */
export interface MonthResult {
  readonly parts: readonly ResultPart[];
  readonly salaries: ReadonlyMap<string, string>;
}

export interface DiscrepancyLine {
  readonly kind: 'PART' | 'SALARY';
  readonly projectId: string | null;
  readonly periodId: string | null;
  readonly assignmentId: string | null;
  readonly projectRoleId: string | null;
  readonly month: BusinessDate;
  readonly before: string;
  readonly after: string;
  readonly delta: string;
}

export interface EmployeeDiscrepancy {
  readonly employeeId: string;
  readonly lines: readonly DiscrepancyLine[];
  readonly delta: string;
  /** Уже учтено поправками открытых месяцев со ссылкой на эту ведомость */
  readonly compensated: string;
  readonly remaining: string;
}

/** Меньше половины тиына — погрешность хранения, а не расхождение. */
const SAME = '0.005';

/**
 * Расхождение защищённого месяца с текущими данными (ТЗ 2.5 §3): суммы ведомости не
 * меняются, показывается разница по исходным строкам. Будущие части закрытого месяца уже
 * закреплены переносами, поэтому входят в разницу; у утверждённого, но не закрытого
 * месяца их пересчитывает следующий месяц.
 */
export function monthDiscrepancies(input: {
  readonly month: BusinessDate;
  readonly closed: boolean;
  readonly stored: MonthResult;
  readonly current: MonthResult;
  /** Сумма поправок сотрудника по этой ведомости, со знаком */
  readonly compensated: ReadonlyMap<string, string>;
}): EmployeeDiscrepancy[] {
  const included = (p: ResultPart) =>
    p.month === input.month ||
    (input.closed &&
      p.month > input.month &&
      firstDayOfMonth(p.periodStartsOn) === input.month);
  const rows = new Map<string, DiscrepancyLine[]>();
  const add = (
    employeeId: string,
    line: Omit<DiscrepancyLine, 'delta'>,
  ): void => {
    const delta = new MoneyDecimal(line.after).minus(line.before);
    if (delta.abs().lt(SAME)) return;
    rows.set(employeeId, [
      ...(rows.get(employeeId) ?? []),
      { ...line, delta: delta.toString() },
    ]);
  };
  const key = (p: ResultPart) => `${p.periodId}/${p.assignmentId}/${p.month}`;
  const before = new Map(
    input.stored.parts.filter(included).map((p) => [key(p), p]),
  );
  const after = new Map(
    input.current.parts.filter(included).map((p) => [key(p), p]),
  );
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(id);
    const now = after.get(id);
    const ref = (now ?? was) as ResultPart;
    add(ref.employeeId, {
      kind: 'PART',
      projectId: ref.projectId,
      periodId: ref.periodId,
      assignmentId: ref.assignmentId,
      projectRoleId: ref.projectRoleId,
      month: ref.month,
      before: was?.amount ?? '0',
      after: now?.amount ?? '0',
    });
  }
  const { salaries } = input.stored;
  for (const id of new Set([
    ...salaries.keys(),
    ...input.current.salaries.keys(),
  ]))
    add(id, {
      kind: 'SALARY',
      projectId: null,
      periodId: null,
      assignmentId: null,
      projectRoleId: null,
      month: input.month,
      before: salaries.get(id) ?? '0',
      after: input.current.salaries.get(id) ?? '0',
    });
  return [...rows].map(([employeeId, lines]) => {
    const delta = lines.reduce((s, l) => s.plus(l.delta), new MoneyDecimal(0));
    const compensated = input.compensated.get(employeeId) ?? '0';
    return {
      employeeId,
      lines,
      delta: delta.toString(),
      compensated,
      remaining: delta.minus(compensated).toString(),
    };
  });
}
