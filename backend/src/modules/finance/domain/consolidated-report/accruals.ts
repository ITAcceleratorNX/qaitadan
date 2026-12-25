import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import { toTenge } from '../adwave-payroll';
import type { AccrualState } from '../adwave-report';
import type { MetricTotal } from '../period-report';
import {
  isPaid,
  type PayLine,
  type PaySection,
  type PaySource,
  type RecipientKind,
} from './pay-lines';
import type { DirectionKind } from './projects';

/** Показатели строки и итогов вкладки «Начисления» (ТЗ 4.1 §3). */
export const PAY_METRICS = [
  'salary',
  'variable',
  'adjustments',
  'incoming',
  'future',
  'payable',
  'projectAmount',
] as const;
export type PayMetric = (typeof PAY_METRICS)[number];
export type PayValues = Readonly<Record<PayMetric, string | null>>;
type ExactValues = Readonly<Record<PayMetric, Decimal | null>>;

export const PAY_SORTS = [
  'employee',
  'salary',
  'variable',
  'adjustments',
  'incoming',
  'future',
  'payable',
] as const;
export type PaySort = (typeof PAY_SORTS)[number];

/** Почему у сотрудника нет общей суммы к выплате (ТЗ 4.1 §5). */
export type PayConflict =
  /** Оклад месяца стоит в выплате двух ведомостей */
  | 'SALARY_TWICE'
  /** Не выбрано, какая ведомость учитывает общий оклад */
  | 'SALARY_UNDECIDED'
  /** Оклад закреплён за направлением, но в его ведомости оклада нет */
  | 'SALARY_NOT_IN_HOME'
  /** Нет ведомости направления, где у сотрудника есть или могут быть начисления */
  | 'STATEMENT_MISSING';

/** Где учтён общий оклад, если смотреть из направления. */
export type SalaryPlace = 'HERE' | 'ELSEWHERE' | 'UNDECIDED' | 'NONE';

export interface DirectionPay extends PayValues {
  readonly directionId: string;
  readonly state: AccrualState;
  readonly salaryPlace: SalaryPlace;
  /** Оклад, переменная часть и поправки месяца без остатков: известно и до ведомости */
  readonly accrued: string | null;
}
export interface PayRow extends PayValues {
  /** Сотрудник и партнёр с одним ID — разные строки */
  readonly key: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly recipientType: RecipientKind;
  readonly state: AccrualState;
  readonly directions: readonly DirectionPay[];
  readonly projects: readonly { readonly id: string; readonly name: string }[];
  readonly conflicts: readonly PayConflict[];
  readonly issues: readonly {
    readonly directionId: string;
    readonly code: string;
  }[];
}
export interface PayFilter {
  readonly employeeId?: string;
  readonly projectId?: string;
  readonly recipientType?: RecipientKind;
  readonly status?: AccrualState;
}
export interface PayTotals extends Readonly<Record<PayMetric, MetricTotal>> {
  readonly recipients: number;
  readonly incomplete: number;
}

const zero = () => new MoneyDecimal(0);

/** Сумма известных частей; null — части есть, но ни одна не рассчитана. */
function known(lines: readonly PayLine[]): Decimal | null {
  const amounts = lines.flatMap((l) => l.amount ?? []);
  return lines.length > 0 && amounts.length === 0
    ? null
    : amounts.reduce<Decimal>((s, a) => s.plus(a), zero());
}

const of = (
  lines: readonly PayLine[],
  section: PaySection,
  component?: PayLine['component'],
) =>
  known(
    lines.filter(
      (l) => l.section === section && (!component || l.component === component),
    ),
  );

interface Exact {
  readonly row: PayRow;
  readonly sums: ExactValues;
  readonly byDirection: ReadonlyMap<string, ExactValues>;
}

/** При отборе по проекту общий оклад, поправки без проекта и выплата скрыты (ТЗ 4.1 §3). */
function directionSums(
  lines: readonly PayLine[],
  source: PaySource,
  byProject: boolean,
): ExactValues {
  const paid = known(lines.filter(isPaid));
  return {
    salary: byProject ? null : of(lines, 'CURRENT', 'SALARY'),
    variable: of(lines, 'CURRENT', 'VARIABLE'),
    adjustments: of(lines, 'CURRENT', 'ADJUSTMENT'),
    incoming: of(lines, 'INCOMING'),
    future: of(lines, 'FUTURE'),
    payable: byProject || !source.hasStatement ? null : paid,
    projectAmount: byProject ? paid : null,
  };
}

function placeOf(lines: readonly PayLine[]): SalaryPlace {
  const salary = lines.filter((l) => l.component === 'SALARY');
  if (salary.some((l) => l.section === 'UNDECIDED')) return 'UNDECIDED';
  if (salary.some(isPaid)) return 'HERE';
  return salary.some((l) => l.section === 'SEPARATE') ? 'ELSEWHERE' : 'NONE';
}

/** Своего оклада нет, а в другой ведомости он есть: «Учтён отдельно» (ТЗ 4.1 §5). */
const seenFrom = (
  lines: readonly PayLine[],
  own: readonly OwnLines[],
): SalaryPlace => {
  const place = placeOf(lines);
  return place === 'NONE' && own.some((o) => placeOf(o.lines) === 'HERE')
    ? 'ELSEWHERE'
    : place;
};

/** Где оклад сотрудника: двойное включение и потеря видны, источник сам не выбирается. */
function salaryConflicts(own: readonly OwnLines[]): PayConflict[] {
  const places = new Map(
    own.map(({ source, lines }) => [source.direction.id, placeOf(lines)]),
  );
  const all = [...places.values()];
  const conflicts: PayConflict[] = [];
  if (all.filter((p) => p === 'HERE').length > 1)
    conflicts.push('SALARY_TWICE');
  if (all.includes('UNDECIDED')) conflicts.push('SALARY_UNDECIDED');
  const lost = own.some(({ lines }) =>
    lines.some(
      (l) =>
        l.component === 'SALARY' &&
        l.section === 'SEPARATE' &&
        l.salaryDirectionId !== null &&
        // Направление не выбрано или закрыто для читателя: о его ведомости ничего не говорим
        places.has(l.salaryDirectionId) &&
        places.get(l.salaryDirectionId) !== 'HERE',
    ),
  );
  if (lost) conflicts.push('SALARY_NOT_IN_HOME');
  return conflicts;
}

interface OwnLines {
  readonly source: PaySource;
  readonly lines: readonly PayLine[];
}

const combine = (values: readonly (Decimal | null)[]) => {
  const present = values.flatMap((v) => v ?? []);
  return values.length > 0 && present.length === 0
    ? null
    : present.reduce<Decimal>((s, v) => s.plus(v), zero());
};
const complete = (values: readonly (Decimal | null)[]) =>
  values.some((v) => v === null) ? null : combine(values);

export interface PayReportInput {
  readonly sources: readonly PaySource[];
  readonly names: ReadonlyMap<string, string>;
  /** Направления сотрудника: в нерассчитанном он может быть, хотя строк ещё нет */
  readonly memberships: ReadonlyMap<string, ReadonlySet<string>>;
  /** Ответили не все направления: сумма сотрудника к выплате неизвестна */
  readonly partial?: boolean;
}

function exactRow(
  input: PayReportInput,
  employeeId: string,
  recipientType: RecipientKind,
  projectId: string | undefined,
): Exact | null {
  const own: OwnLines[] = input.sources.map((source) => ({
    source,
    lines: source.lines.filter(
      (l) =>
        l.employeeId === employeeId &&
        l.recipientType === recipientType &&
        (!projectId || l.projectId === projectId),
    ),
  }));
  const present = own.filter((o) => o.lines.length > 0);
  if (present.length === 0) return null;
  const byProject = projectId !== undefined;
  const isMember = ({ direction }: PaySource) =>
    input.memberships.get(employeeId)?.has(direction.id) ?? false;
  const missing = own.some(
    ({ source, lines }) =>
      !source.hasStatement &&
      (lines.length > 0 || (!source.calculated && isMember(source))),
  );
  const conflicts: PayConflict[] = byProject
    ? []
    : [
        ...salaryConflicts(own),
        ...(missing ? (['STATEMENT_MISSING'] as const) : []),
      ];
  const issues = present.flatMap(({ source, lines }) =>
    [
      ...new Set([
        ...lines.flatMap((l) => l.issues),
        ...(byProject ? [] : (source.employeeIssues.get(employeeId) ?? [])),
      ]),
    ].map((code) => ({ directionId: source.direction.id, code })),
  );
  const byDirection = new Map(
    present.map(({ source, lines }) => [
      source.direction.id,
      directionSums(lines, source, byProject),
    ]),
  );
  const sums = [...byDirection.values()];
  const sum = (metric: PayMetric) => combine(sums.map((s) => s[metric]));
  const doubled = conflicts.some((c) => c !== 'STATEMENT_MISSING');
  const exact: ExactValues = {
    salary: byProject || doubled ? null : sum('salary'),
    variable: sum('variable'),
    adjustments: sum('adjustments'),
    incoming: sum('incoming'),
    future: sum('future'),
    payable:
      byProject || input.partial || conflicts.length
        ? null
        : complete(sums.map((s) => s.payable)),
    projectAmount: byProject ? sum('projectAmount') : null,
  };
  const review = (id?: string) =>
    issues.some((i) => !id || i.directionId === id);
  const stateOf = (needsReview: boolean, locked: boolean): AccrualState =>
    needsReview ? 'NEEDS_REVIEW' : locked ? 'CONFIRMED' : 'PRELIMINARY';
  return {
    sums: exact,
    byDirection,
    row: {
      key: `${recipientType}:${employeeId}`,
      employeeId,
      employeeName: input.names.get(employeeId) ?? '',
      recipientType,
      state: stateOf(
        doubled || review(),
        !missing && present.every(({ source }) => source.locked),
      ),
      ...rounded(exact),
      directions: present.map(({ source, lines }) => ({
        directionId: source.direction.id,
        ...rounded(
          byDirection.get(source.direction.id) ?? exact,
          source.direction.kind,
        ),
        state: stateOf(review(source.direction.id), source.locked),
        salaryPlace: byProject ? ('NONE' as const) : seenFrom(lines, own),
        accrued: byProject
          ? null
          : text(
              known(lines.filter((l) => l.section === 'CURRENT')),
              source.direction.kind,
            ),
      })),
      projects: [
        ...new Map(
          present.flatMap(({ lines }) =>
            lines.flatMap((l) =>
              l.projectId && l.projectName
                ? [[l.projectId, l.projectName] as const]
                : [],
            ),
          ),
        ),
      ].map(([id, name]) => ({ id, name })),
      conflicts,
      issues,
    },
  };
}

/** Точность источника: ведомость AdWave показывает целые тенге, Production — тиыны (ТЗ 4.1 §6). */
const text = (value: Decimal | null, kind?: DirectionKind) =>
  value && (kind === 'ADWAVE' ? toTenge(value) : value.toFixed(2));
const rounded = (values: ExactValues, kind?: DirectionKind): PayValues =>
  Object.fromEntries(
    PAY_METRICS.map((m) => [m, text(values[m], kind)]),
  ) as PayValues;

function totalsOf(
  rows: readonly { readonly row: PayRow; readonly sums: ExactValues }[],
  options: { readonly payable: boolean; readonly kind?: DirectionKind },
): PayTotals {
  const metrics = Object.fromEntries(
    PAY_METRICS.map((metric): [PayMetric, MetricTotal] => {
      const values = rows.flatMap((r) => r.sums[metric] ?? []);
      const hidden = metric === 'payable' && !options.payable;
      return [
        metric,
        {
          value:
            hidden || values.length === 0
              ? null
              : text(combine(values), options.kind),
          included: values.length,
          total: rows.length,
        },
      ];
    }),
  ) as Record<PayMetric, MetricTotal>;
  return {
    ...metrics,
    recipients: rows.length,
    incomplete: rows.filter((r) => r.row.state === 'NEEDS_REVIEW').length,
  };
}

/** Итоги получателей одного типа: по направлениям и вместе. */
export interface PayGroup {
  readonly total: PayTotals;
  readonly directions: readonly (PayTotals & {
    readonly directionId: string;
  })[];
}
export interface PayReport {
  readonly rows: readonly PayRow[];
  readonly employees: PayGroup;
  readonly partners: PayGroup;
  /** Есть хотя бы одна обязательная ведомость, которой нет: общей выплаты не будет */
  readonly statementMissing: boolean;
  /** Не все ведомости утверждены: общий итог предварительный */
  readonly preliminary: boolean;
}

/**
 * Сотрудник — одна строка месяца (ТЗ 4.1 §5). Части складываются точными суммами, оклад берётся
 * из той ведомости, где он учтён, а доли оклада из экономики сюда не попадают.
 */
export function payReport(
  input: PayReportInput,
  { employeeId, projectId, recipientType, status }: PayFilter,
): PayReport {
  const recipients = new Map(
    input.sources.flatMap((s) =>
      s.lines.map((l) => [`${l.recipientType}:${l.employeeId}`, l] as const),
    ),
  );
  const exact = [...recipients.values()]
    .filter((l) => !employeeId || l.employeeId === employeeId)
    .flatMap(
      (l) => exactRow(input, l.employeeId, l.recipientType, projectId) ?? [],
    )
    .filter((r) => !status || r.row.state === status);
  const required = input.sources.filter(
    (s) => !s.calculated || s.lines.length > 0,
  );
  const statementMissing = required.some((s) => !s.hasStatement);
  const group = (type: RecipientKind): PayGroup => {
    const own = exact.filter((r) => r.row.recipientType === type);
    return {
      total: totalsOf(own, { payable: !statementMissing }),
      directions: input.sources.map(({ direction, hasStatement }) => ({
        directionId: direction.id,
        ...totalsOf(
          own.flatMap((r) => {
            const sums = r.byDirection.get(direction.id);
            const part = r.row.directions.find(
              (d) => d.directionId === direction.id,
            );
            return sums && part
              ? [{ row: { ...r.row, state: part.state }, sums }]
              : [];
          }),
          { payable: hasStatement, kind: direction.kind },
        ),
      })),
    };
  };
  return {
    rows: exact
      .map((r) => r.row)
      .filter((r) => !recipientType || r.recipientType === recipientType),
    employees: group('EMPLOYEE'),
    partners: group('PARTNER'),
    statementMissing,
    preliminary: required.some((s) => !s.locked),
  };
}

/** Неизвестные значения — в конце, при равенстве порядок задаёт ID. */
export function sortPay(
  rows: readonly PayRow[],
  sort: PaySort,
  order: 'asc' | 'desc',
): PayRow[] {
  const sign = order === 'asc' ? 1 : -1;
  const compare = (a: PayRow, b: PayRow) => {
    if (sort === 'employee')
      return sign * a.employeeName.localeCompare(b.employeeName, 'ru');
    const value = (r: PayRow) =>
      sort === 'payable' ? (r.payable ?? r.projectAmount) : r[sort];
    const [x, y] = [value(a), value(b)];
    if (x === null) return y === null ? 0 : 1;
    if (y === null) return -1;
    return sign * new MoneyDecimal(x).comparedTo(y);
  };
  return [...rows].sort(
    (a, b) => compare(a, b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
}
