import type { BusinessDate } from '../../../../platform/time/business-date';
import type { MoneyValue } from '../../../../platform/money/money';
import {
  type AccrualLine,
  type BreakdownDetails,
  draftLine,
  type FxRate,
  inKzt,
  type LineDetails,
  type LineHead,
  reviewLine,
} from '../accruals/accrual-line';
import type { PayrollGap } from '../payroll-components';
import type { MonthCalendar } from './month-calendar';
import type { LineRefs, PayrollLine } from './types';

const NO_REFS: Omit<LineRefs, 'employeeId'> = {
  projectId: null,
  projectPeriodId: null,
  assignmentId: null,
  paymentTermId: null,
  taskAcceptanceId: null,
  segmentFrom: null,
  unitNo: null,
};
export type Refs = Pick<LineRefs, 'employeeId'> & Partial<LineRefs>;

/** Начисление: сумма или «Требует уточнения». Без курса валютная строка ждёт его. */
export function accrualLine(
  refs: Refs,
  line: AccrualLine,
  fx: FxRate | null = null,
): PayrollLine {
  const entry = inKzt(line, fx);
  const calculated = entry.line.status === 'DRAFT';
  return {
    ...NO_REFS,
    ...refs,
    key: line.idempotencyKey,
    kind: line.kind,
    state: calculated ? 'CALCULATED' : 'NEEDS_CLARIFICATION',
    amount: entry.amountKzt,
    gaps: entry.line.breakdown.blockers,
    details: entry.line.breakdown,
    entry,
    accrualId: null,
  };
}

/**
 * Строка только в расчёте, без начисления: событие не наступило, правило ещё не выбрано или
 * участие отдельно не оплачивается.
 */
export function informationLine(
  refs: Refs,
  line: Pick<PayrollLine, 'key' | 'kind'> & {
    readonly state: Exclude<PayrollLine['state'], 'CALCULATED'>;
    readonly gaps?: PayrollLine['gaps'];
    readonly details: BreakdownDetails;
  },
): PayrollLine {
  return {
    ...NO_REFS,
    ...refs,
    ...line,
    amount: null,
    gaps: line.gaps ?? [],
    entry: null,
    accrualId: null,
  };
}

/** Расчётный месяц: общий контекст всех составляющих. */
export interface MonthScope {
  readonly month: BusinessDate;
  readonly last: BusinessDate;
  readonly calendar: MonthCalendar;
}

/** Сумма или причины, по которым её нет: с пропуском сумма не считается вовсе. */
export function settledLine(
  refs: Refs,
  head: LineHead,
  gaps: readonly PayrollGap[],
  amount: () => MoneyValue,
  details: LineDetails,
): PayrollLine {
  const [gap, ...others] = gaps;
  return accrualLine(
    refs,
    gap
      ? reviewLine(head, [gap, ...others], details)
      : draftLine(head, amount(), details),
  );
}
