import type { FxRate } from '../accruals/accrual-line';
import { pieceLines } from '../accruals/piece-line';
import { accrualLine } from './payroll-line';
import type { PayrollLine, PieceWork } from './types';

/**
 * Сдельные строки принятой работы (ТЗ 3.2 §5). Месяц — месяц приёмки, а договорный период и
 * исполнитель остаются исходными: поздняя приёмка их не меняет.
 */
export function pieceWorkLines(
  { employeeId, projectId, work, term, missing }: PieceWork,
  conflict: boolean,
  fx: FxRate | null,
): PayrollLine[] {
  const refs = {
    employeeId,
    projectId,
    projectPeriodId: work.periodId,
    assignmentId: work.assignmentId,
    paymentTermId: term?.id ?? null,
    taskAcceptanceId: work.id,
  };
  return pieceLines({ acceptance: work, term, missing, conflict }).map(
    ({ unitNo, line }) => accrualLine({ ...refs, unitNo }, line, fx),
  );
}
