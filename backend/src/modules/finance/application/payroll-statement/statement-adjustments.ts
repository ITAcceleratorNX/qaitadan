import { Injectable } from '@nestjs/common';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { adjustment } from '../../domain/accruals/adjustment';
import type { Discrepancy } from '../../domain/payroll-statement';
import { AdjustmentStore } from '../accrual-adjustments.service';
import { AdjustmentRecords } from '../production-payroll/adjustment-records';

/** Разница, которую нашла сверка утверждённой ведомости. */
export interface StatementCorrection {
  readonly month: BusinessDate;
  readonly amount: string;
  readonly reason: string;
  readonly line: Pick<
    Discrepancy,
    | 'kind'
    | 'employeeId'
    | 'projectId'
    | 'projectPeriodId'
    | 'assignmentId'
    | 'accrualId'
  >;
}

/** Поправка на расхождение утверждённой ведомости (ADR-37 п. 9). */
@Injectable()
export class StatementAdjustments {
  constructor(
    private readonly adjustments: AdjustmentStore,
    private readonly records: AdjustmentRecords,
  ) {}

  /**
   * Относится к строке реестра, а если её там нет или по ней столько не удержать — к той же
   * работе в проекте. Вызывается в транзакции ведомости.
   */
  async create(
    actorUserId: string,
    { line, month, amount, reason }: StatementCorrection,
  ): Promise<string> {
    const { employeeId, projectId, projectPeriodId, assignmentId } = line;
    await this.records.assertOpen(month, {
      employeeId,
      projectId,
      toSalary: line.kind === 'SALARY',
    });
    const source = line.accrualId
      ? await this.adjustments.lockSource(line.accrualId)
      : null;
    // Разница посчитана в тенге, а поправка к строке ведётся в её валюте
    const amounts =
      source?.currency === 'KZT'
        ? adjustment(source, amount)
        : 'ACCRUAL_NOT_APPROVED';
    const after =
      source && typeof amounts !== 'string'
        ? {
            ...(await this.adjustments.create(
              source.id,
              month,
              amounts,
              reason,
              actorUserId,
            )),
            adjustsAccrualId: source.id,
          }
        : await this.adjustments.createGeneral({
            employeeId,
            month,
            amount,
            reason,
            actorUserId,
            work: { projectId, projectPeriodId, assignmentId },
          });
    await this.records.changed(null, after, reason, projectId ?? undefined);
    return after.id;
  }
}
