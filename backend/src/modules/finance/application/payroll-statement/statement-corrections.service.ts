import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import { IdempotentRequests } from '../../../../platform/idempotency';
import { MoneyDecimal } from '../../../../platform/money/money';
import {
  type BusinessDate,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';
import { Clock } from '../../../../platform/time/clock';
import type { Discrepancy } from '../../domain/payroll-statement';
import { PayrollRunStore } from '../production-payroll/payroll-run-store';
import { CorrectionStore } from './correction-store';
import { accessibleStatement } from './statement-access';
import { StatementAdjustments } from './statement-adjustments';
import { StatementDiscrepancies } from './statement-discrepancies';
import { StatementStore } from './statement-store';

interface CorrectionRequest {
  readonly lineKey: string;
  /** Разница на экране: поправка закрывает ровно её. */
  readonly amount: string;
  readonly idempotencyKey: string;
}
export interface NewCorrectionRequest extends CorrectionRequest {
  /** Открытый месяц, в котором поправка войдёт в сумму. */
  readonly month: BusinessDate;
  readonly reason: string;
}
export interface LinkCorrectionRequest extends CorrectionRequest {
  readonly adjustmentId: string;
}
type OpenDiscrepancy = Discrepancy & { readonly difference: string };

/**
 * Поправка на расхождение (ТЗ 3.3 §4): сумму задаёт не человек, а сама разница. Утверждённая
 * ведомость остаётся прежней, одна поправка закрывает одно расхождение.
 */
@Injectable()
export class StatementCorrectionsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly requests: IdempotentRequests,
    private readonly runs: PayrollRunStore,
    private readonly statements: StatementStore,
    private readonly discrepancies: StatementDiscrepancies,
    private readonly store: CorrectionStore,
    private readonly adjustments: StatementAdjustments,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  /** Создаёт поправку в открытом месяце и сразу связывает её с расхождением. */
  create(
    access: AccessContext,
    id: string,
    { month, reason, ...request }: NewCorrectionRequest,
  ) {
    return this.correct(access, id, request, { month, reason }, (row) => {
      if (month <= row.workMonth)
        throw new DomainError('PAYROLL_CORRECTION_MONTH_INVALID');
      return this.adjustments.create(access.userId, {
        line: row,
        month,
        amount: row.difference,
        reason,
      });
    });
  }

  /** Связывает уже оформленную поправку: получатель, проект и сумма должны совпасть. */
  link(
    access: AccessContext,
    id: string,
    { adjustmentId, ...request }: LinkCorrectionRequest,
  ) {
    return this.correct(access, id, request, { adjustmentId }, async (row) => {
      const fitting = (await this.store.candidates([row])).get(row.key) ?? [];
      if (!fitting.some((candidate) => candidate.id === adjustmentId))
        throw new DomainError('PAYROLL_CORRECTION_MISMATCH');
      return adjustmentId;
    });
  }

  private async correct(
    access: AccessContext,
    id: string,
    { lineKey, amount, idempotencyKey }: CorrectionRequest,
    body: Record<string, string>,
    adjustmentFor: (row: OpenDiscrepancy) => Promise<string>,
  ): Promise<{ readonly adjustmentId: string }> {
    const { directionId, month } = await accessibleStatement(
      this.txHost.tx,
      access,
      P.ACCRUAL_ADJUST,
      id,
    );
    return this.requests.run(
      {
        actorId: access.userId,
        operation: 'payroll-statement-correction',
        key: idempotencyKey,
        body: { id, lineKey, amount, ...body },
      },
      async () => {
        await this.runs.lockDirection(directionId);
        const statement = await this.statements.lock(
          directionId,
          utcToBusinessDate(month),
        );
        const row =
          statement &&
          (await this.discrepancies.of(statement)).find(
            ({ key }) => key === lineKey,
          );
        // Пока форму заполняли, расхождение изменилось или его уже закрыли
        const difference = row?.difference ?? null;
        if (!row || !difference || !new MoneyDecimal(amount).eq(difference))
          throw new DomainError('PAYROLL_CORRECTION_CHANGED');
        const adjustmentId = await adjustmentFor({ ...row, difference });
        await this.record(row, adjustmentId, difference, access.userId);
        return { adjustmentId };
      },
    );
  }

  private async record(
    { statementId, key }: Discrepancy,
    accrualId: string,
    amount: string,
    actorId: string,
  ): Promise<void> {
    await this.store.add({
      statementId,
      key,
      accrualId,
      amount,
      actorId,
      at: this.clock.now(),
    });
    await this.audit.record({
      action: 'UPDATE',
      entityType: 'PayrollStatement',
      entityId: statementId,
      changes: { correction: { from: null, to: { key, accrualId, amount } } },
    });
  }
}
