import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';
import {
  DIVERGENCE_REASONS,
  type DivergenceReason,
  lineBasis,
  lineDivergence,
} from '../production-payroll';
import { partKey } from './build';
import type { CarryoverPlan } from './carryover';
import { isLocked } from './lifecycle';
import { isPayable, isUndecided } from './totals';
import type { StatementLine } from './types';

/** Причины расчёта 3.2 и своя: следующий месяц утверждён с другой суммой остатка. */
export const DISCREPANCY_REASONS = [
  ...DIVERGENCE_REASONS,
  'CARRYOVER',
] as const;
export type DiscrepancyReason = (typeof DISCREPANCY_REASONS)[number];

type LineRefs = Pick<
  StatementLine,
  | 'key'
  | 'kind'
  | 'employeeId'
  | 'projectId'
  | 'projectPeriodId'
  | 'assignmentId'
  | 'accrualId'
  | 'workMonth'
>;
export type ApprovedLine = LineRefs & Pick<StatementLine, 'section' | 'amount'>;
/** Строка действующего расчёта того же месяца. */
export interface CheckedLine extends StatementLine {
  readonly diverges: boolean;
  readonly calculatedAmount: string | null;
}

export interface Discrepancy extends LineRefs {
  /** Ведомость, к сумме которой относится поправка. */
  readonly statementId: string;
  readonly reason: DiscrepancyReason;
  /** Утверждено вместе с частями, которые закреплены за следующими месяцами. */
  readonly approved: string;
  /** Сколько должно быть за те же месяцы; null — посчитать нельзя, не хватает данных. */
  readonly calculated: string | null;
  readonly corrected: string;
  /** Осталось исправить; null — неизвестно. */
  readonly difference: string | null;
  readonly gaps: StatementLine['gaps'];
}

export interface DiscrepancyInput {
  readonly statementId: string;
  readonly month: BusinessDate;
  readonly approved: readonly ApprovedLine[];
  readonly current: readonly CheckedLine[];
  /** Остатки ведомости: уже переданные и те, что передаст закрытие. */
  readonly carryovers: readonly CarryoverPlan[];
  /** Входящие части, которые передало закрытие исходного месяца. */
  readonly received: ReadonlySet<string>;
  /** Сумма поправок по ключу строки. */
  readonly corrected: ReadonlyMap<string, string>;
}

/**
 * Чем утверждённая ведомость отличается от действующего расчёта (ADR-37 п. 9). Часть ставки за
 * период сравнивается вместе с остатками, которые она закрепила: сдвиг дат, при котором сумма
 * периода прежняя, поправки не требует.
 */
export function statementDiscrepancies(input: DiscrepancyInput): Discrepancy[] {
  const was = byKey(input.approved.filter(isPayable));
  const now = byKey(
    input.current.filter(
      (line) => was.has(line.key) || isPayable(line) || isUndecided(line),
    ),
  );
  return [
    ...[...new Set([...was.keys(), ...now.keys()])]
      .sort()
      .flatMap((key) => lineDiscrepancy(was.get(key), now.get(key), input)),
    ...input.carryovers.flatMap(targetDiscrepancy),
  ];
}

const byKey = <T extends { readonly key: string }>(lines: readonly T[]) =>
  new Map(lines.map((line) => [line.key, line]));

function lineDiscrepancy(
  was: ApprovedLine | undefined,
  now: CheckedLine | undefined,
  input: DiscrepancyInput,
): Discrepancy[] {
  const line = was ?? now;
  if (!line) return [];
  const { reason, amount, gaps } = verdict(was, now);
  const parts = fixedParts(line, now, input);
  const approved = total([was?.amount, ...parts.map(({ fixed }) => fixed)]);
  const corrected = input.corrected.get(line.key) ?? '0.00';
  const row = {
    ...refs(line),
    // Поправка относится к начислению реестра, а его знает и поздняя строка
    accrualId: was?.accrualId ?? null,
    statementId: input.statementId,
    reason,
    approved: approved.toFixed(2),
    corrected,
    gaps,
  };
  if (amount === null) return [{ ...row, calculated: null, difference: null }];
  const calculated = total([amount, ...parts.map((part) => part.calculated)]);
  const gross = calculated.minus(approved);
  // Поправку оформили к остатку, но исходный месяц ещё не закрыт: сумму закрепит он
  const awaitsSource =
    was?.section === 'INCOMING' && !input.received.has(line.key);
  if (gross.isZero() && awaitsSource) return [];
  const difference = gross.minus(corrected);
  return difference.isZero()
    ? []
    : [
        {
          ...row,
          calculated: calculated.toFixed(2),
          difference: difference.toFixed(2),
        },
      ];
}

/** Сколько даёт новый расчёт за этот месяц; null — данных не хватает. */
function verdict(
  was: ApprovedLine | undefined,
  now: CheckedLine | undefined,
): Pick<Discrepancy, 'gaps'> & {
  readonly reason: DivergenceReason;
  readonly amount: string | null;
} {
  if (!now) return { reason: 'NO_BASIS', amount: '0.00', gaps: [] };
  const own = was ? 'AMOUNT_CHANGED' : 'MONTH_LOCKED';
  if (now.state === 'NEEDS_CLARIFICATION' || isUndecided(now))
    return { reason: own, amount: null, gaps: now.gaps };
  if (!now.diverges)
    return { reason: own, amount: now.amount ?? '0.00', gaps: [] };
  const { reason, gaps } = lineDivergence(now.details) ?? {
    reason: own,
    gaps: [],
  };
  return {
    reason,
    amount: now.calculatedAmount ?? (reason === 'NO_BASIS' ? '0.00' : null),
    gaps,
  };
}

/** Части той же ставки, сумму которых закрепила эта ведомость, и что они дали бы сейчас. */
function fixedParts(
  line: ApprovedLine | CheckedLine,
  now: CheckedLine | undefined,
  { statementId, month, carryovers }: DiscrepancyInput,
) {
  const months = new Map(
    now
      ? lineBasis(now.kind, now.details).months.map((part) => [
          part.month,
          part.amount,
        ])
      : [],
  );
  return carryovers
    .filter(
      (part) =>
        part.isAmountFixed &&
        partKey(part.key, month) === line.key &&
        // Остаток входящей части передал исходный месяц: он её и сверяет
        (part.recordedBy === null
          ? line.section !== 'INCOMING'
          : part.recordedBy === statementId),
    )
    .flatMap(({ amount: fixed, targetMonth, target }) => {
      const calculated = months.get(targetMonth);
      // Основания больше нет: открытый месяц эту часть не начислит
      if (calculated === undefined && !(target && isLocked(target.status)))
        return [];
      return [{ fixed, calculated: calculated ?? '0.00' }];
    });
}

/** Следующий месяц утвердили с другой суммой остатка: поправка относится к его ведомости. */
function targetDiscrepancy(part: CarryoverPlan): Discrepancy[] {
  const { target, state } = part;
  if (!target || state !== 'MISMATCH') return [];
  return [
    {
      ...refs({ ...part, workMonth: part.targetMonth }),
      accrualId: target.accrualId,
      statementId: target.statementId,
      reason: 'CARRYOVER',
      approved: target.amount ?? '0.00',
      calculated: part.amount,
      corrected: target.corrected,
      difference: part.difference,
      gaps: [],
    },
  ];
}

const refs = ({
  key,
  kind,
  employeeId,
  projectId,
  projectPeriodId,
  assignmentId,
  workMonth,
}: Omit<LineRefs, 'accrualId'>) => ({
  key,
  kind,
  employeeId,
  projectId,
  projectPeriodId,
  assignmentId,
  workMonth,
});

const total = (amounts: readonly (string | null | undefined)[]) =>
  amounts.reduce((sum, amount) => sum.plus(amount ?? 0), new MoneyDecimal(0));

export interface DiscrepancySummary {
  readonly count: number;
  /** Строки, разницу которых пока не посчитать. */
  readonly unresolvedCount: number;
  readonly difference: string;
}

export const discrepancySummary = (
  rows: readonly Discrepancy[],
): DiscrepancySummary => ({
  count: rows.length,
  unresolvedCount: rows.filter(({ difference }) => difference === null).length,
  difference: total(rows.map(({ difference }) => difference)).toFixed(2),
});
