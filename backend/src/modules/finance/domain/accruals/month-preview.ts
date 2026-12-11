import type { MonthLine } from './month-calculation';

/** Сохранённая строка оклада или проектной ставки месяца. */
export interface StoredMonthLine {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly kind: string;
  readonly employeeId: string;
  readonly status: string;
  readonly amount: string | null;
  readonly blockerCode: string | null;
  readonly version: number;
}

/**
 * Что сделает расчёт со строкой (ADR-29 D5):
 * NEW — создаст; CHANGED — пересчитает черновик; UNCHANGED — ничего;
 * DIVERGES — утверждённая строка расходится с новым расчётом, остаётся как есть (предупреждение);
 * STALE — черновик больше не нужен (назначение снято), будет отменён.
 */
export type PreviewOutcome =
  'NEW' | 'CHANGED' | 'UNCHANGED' | 'DIVERGES' | 'STALE';

export interface PreviewItem {
  readonly outcome: PreviewOutcome;
  readonly idempotencyKey: string;
  readonly calculated: MonthLine | null;
  readonly stored: StoredMonthLine | null;
}

const RECALCULABLE = new Set(['DRAFT', 'NEEDS_REVIEW']);

function same(line: MonthLine, stored: StoredMonthLine) {
  return (
    line.line.status === stored.status &&
    line.line.amount === stored.amount &&
    line.line.blockerCode === stored.blockerCode
  );
}

function outcomeOf(line: MonthLine, stored: StoredMonthLine | undefined) {
  if (!stored || stored.status === 'CANCELLED') return 'NEW';
  if (!RECALCULABLE.has(stored.status))
    return stored.amount === line.line.amount ? 'UNCHANGED' : 'DIVERGES';
  return same(line, stored) ? 'UNCHANGED' : 'CHANGED';
}

/** Сравнение расчёта с сохранёнными строками месяца: одно и для предпросмотра, и для записи. */
export function previewMonth(
  calculated: readonly MonthLine[],
  stored: readonly StoredMonthLine[],
): PreviewItem[] {
  const byKey = new Map(stored.map((row) => [row.idempotencyKey, row]));
  const items: PreviewItem[] = calculated.map((line) => {
    const row = byKey.get(line.line.idempotencyKey);
    byKey.delete(line.line.idempotencyKey);
    const outcome = outcomeOf(line, row);
    return {
      outcome,
      idempotencyKey: line.line.idempotencyKey,
      calculated: line,
      stored: row ?? null,
    };
  });
  for (const row of byKey.values())
    if (RECALCULABLE.has(row.status))
      items.push({
        outcome: 'STALE',
        idempotencyKey: row.idempotencyKey,
        calculated: null,
        stored: row,
      });
  return items;
}

export function previewSummary(items: readonly PreviewItem[]) {
  const count = (outcome: PreviewOutcome) =>
    items.filter((item) => item.outcome === outcome).length;
  return {
    new: count('NEW'),
    changed: count('CHANGED'),
    unchanged: count('UNCHANGED'),
    diverges: count('DIVERGES'),
    stale: count('STALE'),
    blocked: items.filter(
      (item) => item.calculated?.line.status === 'NEEDS_REVIEW',
    ).length,
  };
}
