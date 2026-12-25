import type { AdjustmentSource, PayrollLine } from './types';

/**
 * Поправка входит в расчёт готовой суммой и один раз. Если строку, к которой она относилась,
 * сняли, поправка ждёт решения: к чему её отнести, система не знает.
 */
export function adjustmentLine(source: AdjustmentSource): PayrollLine {
  const lost = !source.isApproved && (source.source?.cancelled ?? false);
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
    },
    entry: null,
    accrualId: source.accrualId,
  };
}
