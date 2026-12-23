import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { toTenge } from '../adwave-payroll';
import type {
  SnapshotEmployee,
  SnapshotItem,
  SnapshotPart,
} from './snapshot-rows';

export interface DetailDays {
  readonly from: BusinessDate;
  readonly to: BusinessDate;
  readonly days: number;
  readonly periodDays: number;
}

/** Что именно изменилось: часть за месяц, компонент полного периода, оклад или поправка. */
export interface ChangeDetail {
  readonly kind: 'PART' | 'COMPONENT' | 'SALARY' | 'ADJUSTMENT';
  readonly projectId: string | null;
  readonly projectName: string | null;
  readonly roleName: string | null;
  /** Код компонента или вид поправки */
  readonly code: string | null;
  readonly month: BusinessDate | null;
  /** Основание поправки */
  readonly reason: string | null;
  readonly daysBefore: DetailDays | null;
  readonly daysAfter: DetailDays | null;
  /** null — строки не было */
  readonly before: string | null;
  readonly after: string | null;
  readonly delta: string;
}

const EMPTY = {
  projectId: null,
  projectName: null,
  roleName: null,
  code: null,
  month: null,
  reason: null,
  daysBefore: null,
  daysAfter: null,
};
const daysOf = (p?: SnapshotPart): DetailDays | null =>
  p ? { from: p.from, to: p.to, days: p.days, periodDays: p.periodDays } : null;

function amounts(before: string | null, after: string | null) {
  const delta = new MoneyDecimal(after ?? 0).minus(before ?? 0);
  return {
    before: before === null ? null : toTenge(before),
    after: after === null ? null : toTenge(after),
    delta: toTenge(delta),
  };
}
const same = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : new MoneyDecimal(a).equals(b);

/** Объяснение разницы двух версий по сотруднику: проект, роль, даты, компонент, основание. */
export function changeDetails(
  was: SnapshotEmployee | undefined,
  now: SnapshotEmployee | undefined,
): ChangeDetail[] {
  const key = (i: SnapshotItem) => `${i.periodId}/${i.assignmentId}`;
  const before = new Map(was?.items.map((i) => [key(i), i]));
  const after = new Map(now?.items.map((i) => [key(i), i]));
  const rows = [...new Set([...before.keys(), ...after.keys()])].flatMap((k) =>
    itemDetails(before.get(k), after.get(k)),
  );
  const salary = [was?.salary ?? '0', now?.salary ?? '0'] as const;
  if (!same(...salary))
    rows.push({ ...EMPTY, kind: 'SALARY', ...amounts(...salary) });
  const ids = (e?: SnapshotEmployee) =>
    new Set(e?.adjustmentRows.map((a) => a.id));
  const signed = (a: { kind: string; amount: string }) =>
    a.kind === 'PENALTY'
      ? new MoneyDecimal(a.amount).neg().toString()
      : a.amount;
  const adjustment = (
    a: SnapshotEmployee['adjustmentRows'][number],
    added: boolean,
  ): ChangeDetail => ({
    ...EMPTY,
    kind: 'ADJUSTMENT',
    code: a.kind,
    projectId: a.projectId,
    month: a.targetMonth,
    reason: a.reason,
    ...(added ? amounts(null, signed(a)) : amounts(signed(a), null)),
  });
  const [old, fresh] = [ids(was), ids(now)];
  return [
    ...rows,
    ...(now?.adjustmentRows ?? [])
      .filter((a) => !old.has(a.id))
      .map((a) => adjustment(a, true)),
    ...(was?.adjustmentRows ?? [])
      .filter((a) => !fresh.has(a.id))
      .map((a) => adjustment(a, false)),
  ];
}

function itemDetails(
  was: SnapshotItem | undefined,
  now: SnapshotItem | undefined,
): ChangeDetail[] {
  const ref = now ?? was;
  if (!ref) return [];
  const base = {
    ...EMPTY,
    projectId: ref.projectId,
    projectName: ref.projectName,
    roleName: ref.roleName,
  };
  const details: ChangeDetail[] = [];
  const months = new Set(
    [...(was?.parts ?? []), ...(now?.parts ?? [])].map((p) => p.month),
  );
  for (const month of [...months].sort()) {
    const a = was?.parts.find((p) => p.month === month);
    const b = now?.parts.find((p) => p.month === month);
    if (
      a &&
      b &&
      same(a.amount, b.amount) &&
      a.from === b.from &&
      a.to === b.to &&
      a.periodDays === b.periodDays
    )
      continue;
    details.push({
      ...base,
      kind: 'PART',
      month,
      daysBefore: daysOf(a),
      daysAfter: daysOf(b),
      ...amounts(a?.amount ?? null, b?.amount ?? null),
    });
  }
  // Новая или исключённая строка объясняется частями: компоненты сравнивать не с чем
  if (!was || !now) return details;
  const codes = new Set(
    [...was.components, ...now.components].map((c) => c.code),
  );
  for (const code of codes) {
    const a = was.components.find((c) => c.code === code)?.amount ?? null;
    const b = now.components.find((c) => c.code === code)?.amount ?? null;
    if (!same(a, b))
      details.push({ ...base, kind: 'COMPONENT', code, ...amounts(a, b) });
  }
  return details;
}
