import type { FxRate } from '../accruals/accrual-line';
import { lastDayOfMonth } from '../accruals/work-calendar';
import { adjustmentLine } from './adjustments';
import { carriedLine } from './carried';
import { commissionLine } from './commission';
import type { MonthScope } from './payroll-line';
import { pieceWorkLines } from './pieces';
import { projectRateLine } from './project-rate';
import { rateConflicts } from './rate-conflicts';
import { salaryLine } from './salary';
import type { PayrollLine, PayrollMonthInput } from './types';

export type FxLookup = (currency: string, on: string) => FxRate | null;

/**
 * Расчёт месяца Production (ТЗ 3.2): одна чистая функция для кнопки, автоматического
 * обновления, предпросмотра и экономики проекта. Каждое основание даёт одну строку, пропуск в
 * одной строке не мешает остальным.
 */
export function payrollMonth(
  input: PayrollMonthInput,
  fx: FxLookup = () => null,
): PayrollLine[] {
  const { month, calendar } = input;
  const scope: MonthScope = { month, last: lastDayOfMonth(month), calendar };
  const conflicts = rateConflicts(input.participations);
  const lines = [
    ...input.salaries.map((source) => salaryLine(source, scope)),
    ...input.participations.flatMap((part) =>
      part.segments.map((segment) =>
        projectRateLine(
          part,
          segment,
          scope,
          conflicts.rate(part.assignmentId, segment),
        ),
      ),
    ),
    ...input.pieces.flatMap((piece) =>
      pieceWorkLines(
        piece,
        conflicts.piece(piece.work.assignmentId, piece.work.scopeItemId),
        fx(piece.term?.currency ?? 'KZT', piece.work.acceptedOn),
      ),
    ),
    ...input.commissions.map((source) => commissionLine(source, scope)),
  ]
    .filter((line) => line !== null)
    .map((line) => carriedLine(line, input.carried.get(line.key)));
  const keys = new Set(lines.flatMap(({ key, entry }) => (entry ? [key] : [])));
  return [
    ...lines,
    ...input.adjustments.map((source) => adjustmentLine(source, keys)),
  ];
}
