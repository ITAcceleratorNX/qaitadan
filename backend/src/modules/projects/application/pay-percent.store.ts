import type { Page, PageRequest } from '../../../platform/http/page';
import type { BusinessDate } from '../../../platform/time/business-date';
import type { EnumCode } from '../../directory';

export interface PayPercentFields {
  readonly projectPeriodId: string;
  /** null — снова действует правило из условий оплаты. */
  readonly source: EnumCode<'payPercentSource'> | null;
  /** В процентных пунктах, только при ручном вводе. */
  readonly percent?: string | null;
  readonly reason: string;
}
export interface PayPercentRecord {
  readonly id: string;
  readonly projectPeriodId: string;
  readonly versionNo: number;
  readonly source: EnumCode<'payPercentSource'> | null;
  readonly percent: string | null;
  readonly reason: string;
  readonly createdByName: string;
  readonly createdAt: string;
}
export interface NewPayPercent extends PayPercentFields {
  readonly projectId: string;
  readonly assignmentId: string;
  readonly versionNo: number;
  readonly createdById: string;
}

/** Решения о проценте для оплаты: версии только добавляются (ADR-35 п. 5). */
export abstract class PayPercentStore {
  /** Все версии по назначению, новые первыми. */
  abstract list(
    assignmentId: string,
    page: PageRequest,
  ): Promise<Page<PayPercentRecord>>;
  abstract get(id: string): Promise<PayPercentRecord>;
  abstract latest(
    assignmentId: string,
    projectPeriodId: string,
  ): Promise<PayPercentRecord | null>;
  abstract append(fields: NewPayPercent): Promise<PayPercentRecord>;
  /** Срок договорного периода этого проекта, оба дня включительно. */
  abstract period(
    projectId: string,
    id: string,
  ): Promise<{ startsOn: BusinessDate; endsOn: BusinessDate } | null>;
}
