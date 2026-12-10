import type { AccessContext } from '../../../access/policy';
import type { Page, PageRequest } from '../../../platform/http/page';

export interface AccrualBasisFilter extends PageRequest {
  /** Принято с этого момента включительно. */
  readonly from?: string;
  /** Принято до этого момента включительно. */
  readonly to?: string;
  readonly employeeId?: string;
  readonly projectId?: string;
}

/** Ставка для начисления: закреплена в назначении или «Не согласована» (ТЗ §9). */
export type RateStatus = 'AGREED' | 'NOT_AGREED';

/**
 * Основание начисления (ADR-28 D4): строка приёмки со снимком. Сумм нет — их считает
 * будущий модуль начислений по `payment_term_id` и количеству.
 */
export interface AccrualBasis {
  readonly acceptanceId: string;
  readonly taskId: string;
  readonly taskTitle: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly assignmentId: string | null;
  readonly projectId: string | null;
  readonly projectName: string | null;
  readonly projectPeriodId: string | null;
  readonly scopeItemId: string | null;
  readonly workUnitId: string | null;
  readonly quantity: string;
  /** Длительности штук сданной версии в секундах, если единица их требует. */
  readonly durations: number[];
  readonly acceptedAt: Date;
  readonly acceptedById: string;
  readonly submissionId: string;
  readonly paymentTermId: string | null;
  readonly rateStatus: RateStatus;
}

export abstract class AccrualBases {
  abstract list(
    access: AccessContext,
    filter: AccrualBasisFilter,
  ): Promise<Page<AccrualBasis>>;
}
