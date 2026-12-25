import { isDeepStrictEqual } from 'node:util';
import type { LineInKzt } from '../accruals/accrual-line';
import type { PayrollLine } from './types';

/** Сохранённое начисление месяца: то, с чем сравнивается новый расчёт. */
export interface StoredEntry extends Pick<
  PayrollLine,
  | 'kind'
  | 'employeeId'
  | 'projectId'
  | 'projectPeriodId'
  | 'assignmentId'
  | 'paymentTermId'
> {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly status: string;
  readonly amount: string | null;
  readonly amountKzt: string | null;
  readonly blockerCode: string | null;
  readonly breakdown: unknown;
}

/** Строка расчёта, у которой есть начисление. */
export type EntryLine = PayrollLine & { readonly entry: LineInKzt };
export const hasEntry = (line: PayrollLine): line is EntryLine =>
  line.entry !== null;

/**
 * Что сделает запись со строкой реестра (ADR-29 D5):
 * NEW — создаст; CHANGED — пересчитает черновик; UNCHANGED — сумма прежняя;
 * DIVERGES — утверждённая строка расходится с новым расчётом и остаётся как есть;
 * STALE — основания больше нет, черновик будет отменён.
 */
export type EntryOutcome =
  'NEW' | 'CHANGED' | 'UNCHANGED' | 'DIVERGES' | 'STALE';

export interface EntryPlan {
  readonly key: string;
  readonly outcome: EntryOutcome;
  readonly line: EntryLine | null;
  readonly stored: StoredEntry | null;
  /** Сумма та же, но изменились входные данные: расшифровку надо обновить. */
  readonly detailsChanged: boolean;
}

const RECALCULABLE = new Set(['DRAFT', 'NEEDS_REVIEW']);
/** Начисление ещё можно пересчитать. */
export const isRecalculable = ({ status }: Pick<StoredEntry, 'status'>) =>
  RECALCULABLE.has(status);

/** JSON из базы и из расчёта: порядок полей и пропущенные поля значения не имеют. */
const sameJson = (a: unknown, b: unknown) =>
  isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), b ?? null);

const sameResult = (
  { entry, paymentTermId }: EntryLine,
  stored: StoredEntry,
): boolean =>
  entry.line.status === stored.status &&
  entry.line.amount === stored.amount &&
  entry.amountKzt === stored.amountKzt &&
  entry.line.blockerCode === stored.blockerCode &&
  paymentTermId === stored.paymentTermId;

function outcomeOf(line: EntryLine, stored: StoredEntry | undefined) {
  if (!stored || stored.status === 'CANCELLED') return 'NEW';
  if (!isRecalculable(stored))
    return stored.amount === line.entry.line.amount ? 'UNCHANGED' : 'DIVERGES';
  return sameResult(line, stored) ? 'UNCHANGED' : 'CHANGED';
}

/** Сравнение расчёта с реестром: одно для предпросмотра, записи и экономики проекта. */
export function planEntries(
  lines: readonly PayrollLine[],
  stored: readonly StoredEntry[],
): EntryPlan[] {
  const left = new Map(stored.map((row) => [row.idempotencyKey, row]));
  const plans: EntryPlan[] = lines.filter(hasEntry).map((line) => {
    const row = left.get(line.key);
    left.delete(line.key);
    return {
      key: line.key,
      outcome: outcomeOf(line, row),
      line,
      stored: row ?? null,
      detailsChanged:
        row !== undefined &&
        isRecalculable(row) &&
        !sameJson(line.entry.line.breakdown, row.breakdown),
    };
  });
  for (const row of left.values())
    if (row.status !== 'CANCELLED')
      plans.push({
        key: row.idempotencyKey,
        outcome: isRecalculable(row) ? 'STALE' : 'DIVERGES',
        line: null,
        stored: row,
        detailsChanged: false,
      });
  return plans;
}

export function planSummary(plans: readonly EntryPlan[]) {
  const count = (outcome: EntryOutcome) =>
    plans.filter((plan) => plan.outcome === outcome).length;
  return {
    new: count('NEW'),
    changed: count('CHANGED'),
    unchanged: count('UNCHANGED'),
    diverges: count('DIVERGES'),
    stale: count('STALE'),
    blocked: plans.filter(
      ({ line }) => line?.entry.line.status === 'NEEDS_REVIEW',
    ).length,
  };
}
