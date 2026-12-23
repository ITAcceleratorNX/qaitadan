import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { toTenge } from '../adwave-payroll';
import type {
  SnapshotEmployee,
  SnapshotItem,
  SnapshotPart,
} from '../adwave-statement';

export const ACCRUAL_STATES = [
  'CONFIRMED',
  'PRELIMINARY',
  'NEEDS_REVIEW',
] as const;
export type AccrualState = (typeof ACCRUAL_STATES)[number];

export const ACCRUAL_SORTS = [
  'employee',
  'confirmed',
  'preliminary',
  'incoming',
  'payable',
  'future',
] as const;
export type AccrualSort = (typeof ACCRUAL_SORTS)[number];

/** Подтверждён ли перенос исходной ведомостью (ТЗ 2.7 §4 «Контроль источника»). */
export type CarryState =
  | 'CONFIRMED'
  | 'SOURCE_NOT_CLOSED'
  | 'SOURCE_MISSING'
  | 'AMOUNT_DIFFERS'
  | 'NOT_IN_MONTH';

export interface CarryRecord {
  readonly periodId: string;
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly roleName: string;
  readonly sourceMonth: BusinessDate;
  readonly statementId: string;
  readonly amount: string;
}

export interface AccrualsSource {
  readonly month: BusinessDate;
  readonly employees: readonly SnapshotEmployee[];
  /** Ведомость утверждена или закрыта: суммы месяца закреплены */
  readonly locked: boolean;
  /** Ведомость есть: из неё берётся итог к выплате */
  readonly hasStatement: boolean;
  /** Закреплённые переносы, у которых целевой месяц — этот */
  readonly carried: readonly CarryRecord[];
  /** Ведомости прежних месяцев */
  readonly statements: ReadonlyMap<
    BusinessDate,
    { readonly id: string; readonly status: string }
  >;
}

export interface CarryLine {
  /** Исходная часть: период и назначение вместе с целевым месяцем */
  readonly periodId: string;
  readonly assignmentId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly roleName: string;
  readonly sourceMonth: BusinessDate;
  readonly targetMonth: BusinessDate;
  readonly amount: string;
  readonly statementId: string | null;
  readonly state: CarryState;
}

export interface AccrualReportRow {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly state: AccrualState;
  readonly projects: readonly { readonly id: string; readonly name: string }[];
  readonly confirmed: string;
  readonly preliminary: string;
  /** null — отбор по проекту: общий оклад и остатки сотрудника не показываются */
  readonly salary: string | null;
  /** Со знаком: штраф отрицательный */
  readonly penalties: string;
  readonly adjustments: string;
  readonly incoming: string;
  readonly future: string;
  /** null — ведомости ещё нет или выбран проект */
  readonly payable: string | null;
  /** «Начисления по проекту»; null — проект не выбран */
  readonly projectAmount: string | null;
  readonly issueCodes: readonly string[];
  readonly carryProblems: number;
}

export interface AccrualsFilter {
  readonly employeeId?: string;
  readonly projectId?: string;
  readonly status?: AccrualState;
}

const zero = () => new MoneyDecimal(0);
const total = <T>(rows: readonly T[], pick: (row: T) => Decimal.Value) =>
  rows.reduce<Decimal>((s, r) => s.plus(pick(r)), zero());
const startedIn = (i: SnapshotItem, month: BusinessDate) =>
  firstDayOfMonth(i.periodStartsOn) === month;
const signed = (a: { kind: string; amount: string }) =>
  a.kind === 'PENALTY' ? new MoneyDecimal(a.amount).neg() : a.amount;

/** Строки начислений, относящиеся к проекту: без общего оклада и поправок без привязки. */
export function onlyProject(
  e: SnapshotEmployee,
  projectId: string | undefined,
): SnapshotEmployee {
  if (!projectId) return e;
  return {
    ...e,
    items: e.items.filter((i) => i.projectId === projectId),
    adjustmentRows: e.adjustmentRows.filter((a) => a.projectId === projectId),
  };
}

interface PartRef {
  readonly item: SnapshotItem;
  readonly part: SnapshotPart;
}
const partsOf = (e: SnapshotEmployee): PartRef[] =>
  e.items.flatMap((item) => item.parts.map((part) => ({ item, part })));

/** Входящие и будущие части сотрудника со связью с исходной ведомостью. */
export function carryLines(source: AccrualsSource, e: SnapshotEmployee) {
  const { month } = source;
  const line = (
    { item, part }: PartRef,
    more: Pick<
      CarryLine,
      'sourceMonth' | 'targetMonth' | 'statementId' | 'state'
    >,
  ): CarryLine => ({
    periodId: item.periodId,
    assignmentId: item.assignmentId,
    projectId: item.projectId,
    projectName: item.projectName,
    roleName: item.roleName,
    amount: toTenge(part.amount),
    ...more,
  });
  const own = source.carried.filter((c) => c.employeeId === e.employeeId);
  const same = (c: CarryRecord, i: SnapshotItem) =>
    c.periodId === i.periodId && c.assignmentId === i.assignmentId;
  const incoming = partsOf(e)
    .filter(
      ({ item, part }) =>
        part.month === month &&
        !startedIn(item, month) &&
        !new MoneyDecimal(part.amount).isZero(),
    )
    .map((ref) => {
      const sourceMonth = firstDayOfMonth(ref.item.periodStartsOn);
      const record = own.find((c) => same(c, ref.item));
      const statement = source.statements.get(sourceMonth);
      const state: CarryState = record
        ? new MoneyDecimal(record.amount).equals(ref.part.amount)
          ? 'CONFIRMED'
          : 'AMOUNT_DIFFERS'
        : statement && statement.status !== 'CLOSED'
          ? 'SOURCE_NOT_CLOSED'
          : 'SOURCE_MISSING';
      return line(ref, {
        sourceMonth: record?.sourceMonth ?? sourceMonth,
        targetMonth: month,
        statementId: record?.statementId ?? statement?.id ?? null,
        state,
      });
    });
  // Перенос записан, а в месяце его нет: строку не создаём, а называем расхождение
  const lost = own
    .filter(
      (c) =>
        !e.items.some(
          (i) => same(c, i) && i.parts.some((p) => p.month === month),
        ),
    )
    .map((c): CarryLine => ({
      periodId: c.periodId,
      assignmentId: c.assignmentId,
      projectId: c.projectId,
      projectName: c.projectName,
      roleName: c.roleName,
      sourceMonth: c.sourceMonth,
      targetMonth: month,
      amount: toTenge(c.amount),
      statementId: c.statementId,
      state: 'NOT_IN_MONTH',
    }));
  const here = source.statements.get(month);
  const future = partsOf(e)
    .filter(
      ({ item, part }) =>
        part.month > month &&
        startedIn(item, month) &&
        !new MoneyDecimal(part.amount).isZero(),
    )
    .map((ref) =>
      line(ref, {
        sourceMonth: month,
        targetMonth: ref.part.month,
        statementId: here?.id ?? null,
        state: here?.status === 'CLOSED' ? 'CONFIRMED' : 'SOURCE_NOT_CLOSED',
      }),
    );
  return { incoming: [...incoming, ...lost], future };
}

interface Exact {
  readonly row: AccrualReportRow;
  readonly sums: Readonly<
    Record<
      | 'confirmed'
      | 'preliminary'
      | 'incoming'
      | 'future'
      | 'payable'
      | 'salary'
      | 'penalties'
      | 'adjustments'
      | 'openingBalance',
      Decimal
    >
  > & { readonly project: Decimal };
}

function reportRow(
  source: AccrualsSource,
  full: SnapshotEmployee,
  projectId: string | undefined,
): Exact {
  const { month, locked } = source;
  const e = onlyProject(full, projectId);
  const parts = partsOf(e).filter((r) => r.part.month === month);
  const fixed = (r: PartRef) => locked || r.part.carried === true;
  const confirmed = total(parts.filter(fixed), (r) => r.part.amount);
  const preliminary = total(
    parts.filter((r) => !fixed(r)),
    (r) => r.part.amount,
  );
  const current = e.adjustmentRows.filter((a) => a.targetMonth === month);
  const penalties = total(
    current.filter((a) => a.kind === 'PENALTY'),
    signed,
  );
  const adjustments = total(
    current.filter((a) => a.kind !== 'PENALTY'),
    signed,
  );
  const project = confirmed.plus(preliminary).plus(total(current, signed));
  const incoming = projectId
    ? total(
        parts.filter((r) => !startedIn(r.item, month)),
        (r) => r.part.amount,
      )
    : new MoneyDecimal(e.incoming);
  const future = projectId
    ? total(
        partsOf(e).filter(
          (r) => r.part.month > month && startedIn(r.item, month),
        ),
        (r) => r.part.amount,
      ).plus(
        total(
          e.adjustmentRows.filter((a) => a.targetMonth > month),
          signed,
        ),
      )
    : total(e.future, (f) => f.amount);
  const payable = new MoneyDecimal(e.preliminary);
  const issueCodes = [
    ...new Set([
      ...(projectId ? [] : e.issueCodes),
      ...e.items.flatMap((i) => i.issueCodes),
    ]),
  ];
  const complete = projectId ? issueCodes.length === 0 : e.complete;
  const carry = carryLines(source, e);
  return {
    row: {
      employeeId: e.employeeId,
      employeeName: e.employeeName,
      state: !complete ? 'NEEDS_REVIEW' : locked ? 'CONFIRMED' : 'PRELIMINARY',
      projects: [
        ...new Map(e.items.map((i) => [i.projectId, i.projectName])).entries(),
      ].map(([id, name]) => ({ id, name })),
      confirmed: toTenge(confirmed),
      preliminary: toTenge(preliminary),
      salary: projectId ? null : toTenge(e.salary),
      penalties: toTenge(penalties),
      adjustments: toTenge(adjustments),
      incoming: toTenge(incoming),
      future: toTenge(future),
      payable: projectId || !source.hasStatement ? null : toTenge(payable),
      projectAmount: projectId ? toTenge(project) : null,
      issueCodes,
      carryProblems: carry.incoming.filter(
        (c) => c.state !== 'CONFIRMED' && c.state !== 'SOURCE_NOT_CLOSED',
      ).length,
    },
    sums: {
      confirmed,
      preliminary,
      incoming,
      future,
      payable,
      project,
      penalties,
      adjustments,
      salary: new MoneyDecimal(e.salary),
      openingBalance: new MoneyDecimal(e.openingBalance ?? 0),
    },
  };
}

/** Строка — сотрудник за месяц; итоги складываются из точных сумм до округления. */
export function accrualRows(source: AccrualsSource, filter: AccrualsFilter) {
  const { projectId } = filter;
  const exact = source.employees
    .filter((e) => !filter.employeeId || e.employeeId === filter.employeeId)
    .filter((e) => {
      if (!projectId) return true;
      const own = onlyProject(e, projectId);
      return own.items.length > 0 || own.adjustmentRows.length > 0;
    })
    .map((e) => reportRow(source, e, projectId))
    .filter((r) => !filter.status || r.row.state === filter.status);
  const sum = (key: keyof Exact['sums']) =>
    toTenge(total(exact, (r) => r.sums[key]));
  return {
    rows: exact.map((r) => r.row),
    totals: {
      employees: exact.length,
      incomplete: exact.filter((r) => r.row.state === 'NEEDS_REVIEW').length,
      confirmed: sum('confirmed'),
      preliminary: sum('preliminary'),
      // Вместе с частями складываются в сумму к выплате; при отборе по проекту общие
      // оклад и остаток прежнего реестра скрыты
      salary: projectId ? null : sum('salary'),
      penalties: sum('penalties'),
      adjustments: sum('adjustments'),
      openingBalance: projectId ? null : sum('openingBalance'),
      incoming: sum('incoming'),
      future: sum('future'),
      payable: projectId || !source.hasStatement ? null : sum('payable'),
      projectAmount: projectId ? sum('project') : null,
    },
  };
}

export function sortAccruals(
  rows: readonly AccrualReportRow[],
  sort: AccrualSort,
  order: 'asc' | 'desc',
) {
  const sign = order === 'asc' ? 1 : -1;
  const compare = (a: AccrualReportRow, b: AccrualReportRow) => {
    if (sort === 'employee')
      return sign * a.employeeName.localeCompare(b.employeeName, 'ru');
    const value = (r: AccrualReportRow) =>
      sort === 'payable' ? (r.payable ?? r.projectAmount) : r[sort];
    const [x, y] = [value(a), value(b)];
    if (x === null) return y === null ? 0 : 1;
    if (y === null) return -1;
    return sign * new MoneyDecimal(x).comparedTo(y);
  };
  return [...rows].sort(
    (a, b) => compare(a, b) || a.employeeId.localeCompare(b.employeeId),
  );
}
