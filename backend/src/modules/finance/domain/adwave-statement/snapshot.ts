import { MoneyDecimal } from '../../../../platform/money/money';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { toTenge } from '../adwave-payroll';

/**
 * Снимок версии ведомости (ТЗ 2.3–2.4 §6): состав с ID строк, версией запуска, значениями,
 * источниками и итогами. Имена записаны в момент формирования, поэтому смена справочника
 * не меняет историческую выгрузку. Суммы — точные строки расчёта 2.2, без пересчёта.
 */
export interface SnapshotPart {
  readonly month: BusinessDate;
  readonly from: BusinessDate;
  readonly to: BusinessDate;
  readonly days: number;
  readonly periodDays: number;
  readonly sharePercent: string;
  readonly amount: string;
  /** Сумма закреплена переносом закрытого месяца, а не пересчитана */
  readonly carried?: boolean;
}

export interface SnapshotItem {
  readonly periodId: string;
  readonly assignmentId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly projectRoleId: string;
  readonly roleCode: string;
  readonly roleName: string;
  readonly periodStartsOn: BusinessDate;
  readonly periodEndsOn: BusinessDate;
  readonly fullAmount: string;
  readonly rateGrade: string | null;
  readonly sharePercent: string;
  readonly validFrom: BusinessDate;
  readonly lastDay: BusinessDate | null;
  readonly zeroReason: string | null;
  readonly components: readonly {
    readonly code: string;
    readonly amount: string | null;
    readonly zeroReason?: string;
  }[];
  readonly issueCodes: readonly string[];
  readonly parts: readonly SnapshotPart[];
}

export interface SnapshotAdjustment {
  readonly id: string;
  readonly kind: string;
  readonly amount: string;
  readonly reason: string;
  readonly targetMonth: BusinessDate;
  readonly projectId: string | null;
  readonly sourceStatementId: string | null;
}

export interface SnapshotEmployee {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly newParts: string;
  readonly incoming: string;
  readonly openingBalance: string | null;
  readonly salary: string;
  readonly salaryProjectCount: number | null;
  readonly penalties: string;
  readonly adjustments: string;
  readonly monthTotal: string;
  readonly preliminary: string;
  readonly future: readonly { month: BusinessDate; amount: string }[];
  readonly complete: boolean;
  readonly issueCodes: readonly string[];
  readonly items: readonly SnapshotItem[];
  readonly adjustmentRows: readonly SnapshotAdjustment[];
}

export interface StatementSnapshot {
  readonly month: BusinessDate;
  readonly directionId: string;
  readonly directionName: string;
  readonly run: {
    readonly id: string;
    readonly calculatedOn: BusinessDate;
    readonly rulesVersion: string;
    readonly inputHash: string;
    readonly status: string;
  };
  readonly employees: readonly SnapshotEmployee[];
  readonly issues: readonly {
    readonly code: string;
    readonly employeeId?: string;
    readonly projectId?: string;
    readonly employeeName?: string;
    readonly projectName?: string;
    readonly action: string | null;
  }[];
}

export interface SnapshotTotals {
  readonly newParts: string;
  readonly salaries: string;
  readonly penalties: string;
  readonly adjustments: string;
  readonly monthTotal: string;
  readonly incoming: string;
  readonly preliminary: string;
  readonly future: string;
  readonly employees: number;
  readonly incompleteEmployees: number;
}

const sum = (values: readonly string[]) =>
  values.reduce((s, v) => s.plus(v), new MoneyDecimal(0));

/**
 * Итоги версии из точных строк: суммируются значения до округления, до тенге
 * округляется только итог. Отображаемые округлённые строки не складываются.
 */
export function snapshotTotals(snapshot: StatementSnapshot): SnapshotTotals {
  const field = (pick: (e: SnapshotEmployee) => string) =>
    toTenge(sum(snapshot.employees.map(pick)));
  return {
    newParts: field((e) => e.newParts),
    salaries: field((e) => e.salary),
    penalties: field((e) => e.penalties),
    adjustments: field((e) => e.adjustments),
    monthTotal: field((e) => e.monthTotal),
    incoming: field((e) => e.incoming),
    preliminary: field((e) => e.preliminary),
    future: toTenge(
      sum(snapshot.employees.flatMap((e) => e.future.map((f) => f.amount))),
    ),
    employees: snapshot.employees.length,
    incompleteEmployees: snapshot.employees.filter((e) => !e.complete).length,
  };
}

/**
 * Сверка итогов (§3 «Суммы»): итог ведомости должен совпадать с точными данными
 * запуска 2.2. Расхождение не выравнивается поправкой — показывается с источником.
 */
export function totalsMismatch(
  snapshot: StatementSnapshot,
  runTotals: { preliminary: string; monthTotal: string; future: string },
) {
  const own = snapshotTotals(snapshot);
  const diffs = (['preliminary', 'monthTotal', 'future'] as const).flatMap(
    (key) =>
      own[key] === runTotals[key]
        ? []
        : [{ field: key, statement: own[key], run: runTotals[key] }],
  );
  return diffs;
}

export type RowChange = 'ADDED' | 'REMOVED' | 'CHANGED';

export interface EmployeeDiff {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly change: RowChange;
  readonly before: string | null;
  readonly after: string | null;
  readonly delta: string;
  /** Какие показатели изменились: части, оклад, поправки, остаток, будущие месяцы */
  readonly fields: readonly string[];
}

const COMPARED = [
  'newParts',
  'incoming',
  'salary',
  'penalties',
  'adjustments',
  'preliminary',
] as const;

const futureTotal = (e: SnapshotEmployee) =>
  sum(e.future.map((f) => f.amount)).toString();

/**
 * Изменения после пересчёта (§5 «Повторная проверка»): по сотруднику — старая сумма к
 * выплате, новая, разница и что изменилось; добавленные и исключённые строки отдельно.
 */
export function diffSnapshots(
  previous: StatementSnapshot,
  next: StatementSnapshot,
): {
  rows: EmployeeDiff[];
  totalBefore: string;
  totalAfter: string;
  delta: string;
} {
  const before = new Map(previous.employees.map((e) => [e.employeeId, e]));
  const after = new Map(next.employees.map((e) => [e.employeeId, e]));
  const ids = [...new Set([...before.keys(), ...after.keys()])];
  const rows: EmployeeDiff[] = [];
  for (const id of ids) {
    const was = before.get(id);
    const now = after.get(id);
    const name = (now ?? was)?.employeeName ?? id;
    if (!was || !now) {
      const row = (now ?? was) as SnapshotEmployee;
      const amount = toTenge(row.preliminary);
      rows.push({
        employeeId: id,
        employeeName: name,
        change: now ? 'ADDED' : 'REMOVED',
        before: was ? amount : null,
        after: now ? amount : null,
        delta: now ? amount : toTenge(new MoneyDecimal(row.preliminary).neg()),
        fields: [],
      });
      continue;
    }
    const fields = COMPARED.filter(
      (key) => !new MoneyDecimal(was[key]).equals(now[key]),
    ).map(String);
    if (!new MoneyDecimal(futureTotal(was)).equals(futureTotal(now)))
      fields.push('future');
    if (fields.length === 0) continue;
    rows.push({
      employeeId: id,
      employeeName: name,
      change: 'CHANGED',
      before: toTenge(was.preliminary),
      after: toTenge(now.preliminary),
      delta: toTenge(new MoneyDecimal(now.preliminary).minus(was.preliminary)),
      fields,
    });
  }
  rows.sort((a, b) => a.employeeName.localeCompare(b.employeeName, 'ru'));
  const totalBefore = snapshotTotals(previous).preliminary;
  const totalAfter = snapshotTotals(next).preliminary;
  return {
    rows,
    totalBefore,
    totalAfter,
    delta: toTenge(new MoneyDecimal(totalAfter).minus(totalBefore)),
  };
}

export interface PlannedCarryover {
  readonly targetMonth: BusinessDate;
  readonly periodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly projectRoleId: string;
  readonly roleCode: string;
  readonly roleName: string;
  readonly periodStartsOn: BusinessDate;
  readonly part: SnapshotPart;
  readonly fullAmount: string;
}

/**
 * Переносы закрываемого месяца (§4): части новых периодов этого месяца, которые полагаются
 * за будущие месяцы. Одна часть (период, назначение, целевой месяц) — один перенос.
 * Части периодов, начатых раньше, уже перенесены их собственными месяцами.
 */
export function plannedCarryovers(
  snapshot: StatementSnapshot,
): PlannedCarryover[] {
  const month = firstDayOfMonth(snapshot.month);
  return snapshot.employees.flatMap((e) =>
    e.items
      .filter((i) => firstDayOfMonth(i.periodStartsOn) === month)
      .flatMap((i) =>
        i.parts
          .filter((p) => p.month > month && new MoneyDecimal(p.amount).gt(0))
          .map((part) => ({
            targetMonth: part.month,
            periodId: i.periodId,
            projectId: i.projectId,
            projectName: i.projectName,
            assignmentId: i.assignmentId,
            employeeId: e.employeeId,
            employeeName: e.employeeName,
            projectRoleId: i.projectRoleId,
            roleCode: i.roleCode,
            roleName: i.roleName,
            periodStartsOn: i.periodStartsOn,
            part,
            fullAmount: i.fullAmount,
          })),
      ),
  );
}

/** Ключ переноса: исходная часть и целевой месяц. */
export const carryoverKey = (c: {
  periodId: string;
  assignmentId: string;
  targetMonth: string;
}) => `${c.periodId}/${c.assignmentId}/${c.targetMonth}`;
