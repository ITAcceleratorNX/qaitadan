import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import type { BusinessDate } from '../../../platform/time/business-date';
import {
  adjustment,
  adjustmentMonth,
  type AdjustedSource,
  type AdjustmentAmounts,
} from '../domain/accruals/adjustment';
import { AccrualStore, type StoredAccrual } from './accrual-store';
import { StatementLocks } from './payroll-statement/statement-locks';

export interface AdjustmentInput {
  /** Подписанная дельта в валюте исходной строки. */
  readonly amount: string;
  readonly reason: string;
}

/** Поправка за месяц без исходной строки, в тенге (ADR-36 п. 8, ADR-37 п. 9). */
export interface GeneralAdjustment {
  readonly employeeId: string;
  readonly month: BusinessDate;
  readonly amount: string;
  readonly reason: string;
  readonly actorUserId: string;
  /** Работа в проекте, начисление за которую в реестр не попало: месяц уже утвердили. */
  readonly work?: {
    readonly projectId: string | null;
    readonly projectPeriodId: string | null;
    readonly assignmentId: string | null;
  };
}

/** Исходная строка вместе с тем, чья она: по этому находят ведомость месяца. */
export type LockedSource = AdjustedSource & {
  readonly employeeId: string;
  readonly projectId: string | null;
};

/** Корректировки утверждённых начислений (ADR-29 D6). */
export abstract class AdjustmentStore {
  /** Исходная строка FOR UPDATE: номера корректировок и итог основания считаются по очереди. */
  abstract lockSource(id: string): Promise<LockedSource | null>;
  abstract create(
    sourceId: string,
    month: BusinessDate,
    amounts: AdjustmentAmounts,
    reason: string,
    actorUserId: string,
  ): Promise<StoredAccrual>;
  abstract createGeneral(input: GeneralAdjustment): Promise<StoredAccrual>;
}

@Injectable()
export class AccrualAdjustmentsService {
  constructor(
    private readonly store: AdjustmentStore,
    private readonly accruals: AccrualStore,
    private readonly audit: AuditWriter,
    private readonly calendar: BusinessCalendar,
    private readonly locks: StatementLocks,
  ) {}

  /** Корректировка — черновик текущего открытого месяца; утверждается вместе с ним. */
  @Transactional()
  async adjust(access: AccessContext, id: string, input: AdjustmentInput) {
    const month = adjustmentMonth(this.calendar.today());
    if ((await this.accruals.lockMonth(month)) !== 'OPEN')
      throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    const source = await this.store.lockSource(id);
    if (!source) throw new DomainError('NOT_FOUND');
    await this.locks.assertOpen(month, {
      ...source,
      toSalary: source.kind === 'SALARY',
    });
    const amounts = adjustment(source, input.amount);
    if (typeof amounts === 'string') throw new DomainError(amounts);
    const after = await this.store.create(
      id,
      month,
      amounts,
      input.reason,
      access.userId,
    );
    await this.audit.recordChange({
      entityType: 'Accrual',
      entityId: after.id,
      before: null,
      after: { ...after, adjustsAccrualId: id, total: amounts.total },
      reason: input.reason,
    });
    return after;
  }
}
