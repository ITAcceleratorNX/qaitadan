import type { AdjustmentSource, PayrollLine } from './types';

/** Эти начисления создаёт и снимает сам расчёт; остальные вносит человек. */
const CALCULATED_KINDS = new Set<string>([
  'SALARY',
  'PROJECT_RATE',
  'PER_UNIT',
  'COMMISSION',
]);

/**
 * Поправка входит в расчёт готовой суммой и один раз. Если строку, к которой она относилась,
 * сняли, поправка ждёт решения: к чему её отнести, система не знает. Строка может исчезнуть и в
 * этом же расчёте, поэтому сверяются его основания `keys`, а не прежний статус в реестре.
 */
export function adjustmentLine(
  source: AdjustmentSource,
  keys: ReadonlySet<string>,
): PayrollLine {
  const lost = !source.isApproved && isLost(source.source, keys);
  return {
    employeeId: source.employeeId,
    projectId: source.projectId,
    projectPeriodId: source.projectPeriodId,
    assignmentId: source.assignmentId,
    paymentTermId: source.paymentTermId,
    taskAcceptanceId: null,
    segmentFrom: null,
    unitNo: null,
    key: `adjustment:${source.accrualId}`,
    kind: 'ADJUSTMENT',
    state: lost ? 'NEEDS_CLARIFICATION' : 'CALCULATED',
    amount: lost ? null : source.amount,
    gaps: lost ? ['ADJUSTMENT_SOURCE_LOST'] : [],
    details: {
      formula: 'entered',
      paymentTermId: source.paymentTermId,
      amount: source.amount,
      reason: source.reason,
      source: source.source,
      // Исходной строки в реестре нет: месяц и основание известны из расхождения
      ...(!source.source && source.corrects && { corrects: source.corrects }),
    },
    entry: null,
    accrualId: source.accrualId,
  };
}

function isLost(
  line: AdjustmentSource['source'],
  keys: ReadonlySet<string>,
): boolean {
  if (!line || line.status === 'APPROVED') return false;
  return CALCULATED_KINDS.has(line.kind)
    ? !keys.has(line.key)
    : line.status === 'CANCELLED';
}
