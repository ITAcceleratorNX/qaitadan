import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import { IdempotentRequests } from '../../../../platform/idempotency';
import {
  type BusinessDate,
  firstDayOfMonth,
} from '../../../../platform/time/business-date';
import { Clock } from '../../../../platform/time/clock';
import { isLocked } from '../../domain/payroll-statement';
import { AccrualStore } from '../accrual-store';
import { payrollDirection } from '../payroll-rules-query';
import { PayrollRunStore } from '../production-payroll/payroll-run-store';
import { RUN_TRANSACTION } from '../production-payroll/payroll-runs.service';
import { type StatementContent, StatementContents } from './statement-content';
import { type StatementHead, StatementStore } from './statement-store';

export interface StatementFormRequest {
  readonly directionId: string;
  readonly month: BusinessDate;
  /** Расчёт, который видел пользователь: другой действующий — конфликт. */
  readonly runId: string;
  /** Версия ведомости на экране; null — ведомости ещё не было. */
  readonly expectedRevision: number | null;
  readonly idempotencyKey: string;
}

/**
 * «Сформировать» и «Обновить» ведомость (ТЗ 3.3 §3). Содержание берётся из расчёта 3.2 целиком;
 * если оно прежнее, новая версия не появляется.
 */
@Injectable()
export class PayrollStatementsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly requests: IdempotentRequests,
    private readonly runs: PayrollRunStore,
    private readonly accruals: AccrualStore,
    private readonly contents: StatementContents,
    private readonly store: StatementStore,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  /** Возвращает ID ведомости. */
  async form(
    access: AccessContext,
    { idempotencyKey, ...request }: StatementFormRequest,
  ): Promise<string> {
    const { directionId, runId, expectedRevision } = request;
    await payrollDirection(
      this.txHost.tx,
      access,
      P.ACCRUAL_CALCULATE,
      directionId,
    );
    const month = firstDayOfMonth(request.month);
    const { id } = await this.txHost.withTransaction(RUN_TRANSACTION, () =>
      this.requests.run(
        {
          actorId: access.userId,
          operation: 'payroll-statement-form',
          key: idempotencyKey,
          body: { directionId, month, runId, expectedRevision },
        },
        async () => {
          await this.runs.lockDirection(directionId);
          // Месяц подтвердили прежним способом: его суммы уже утверждены без ведомости
          if ((await this.accruals.lockMonth(month)) !== 'OPEN')
            throw new DomainError('ACCRUAL_PERIOD_CLOSED');
          const content = await this.selected(directionId, month, runId);
          const statement = await this.store.lock(directionId, month);
          assertEditable(statement, expectedRevision);
          if (statement?.contentHash === content.hash)
            return { id: statement.id };
          return {
            id: await this.write(directionId, month, access.userId, {
              statement,
              content,
            }),
          };
        },
      ),
    );
    return id;
  }

  private async selected(
    directionId: string,
    month: BusinessDate,
    runId: string,
  ): Promise<StatementContent> {
    const content = await this.contents.build(directionId, month);
    if (!content) throw new DomainError('PAYROLL_STATEMENT_NO_RUN');
    if (content.run.id !== runId)
      throw new DomainError('PAYROLL_RUN_OUTDATED', {
        currentVersion: content.run.versionNo,
      });
    if (!content.lines.length) throw new DomainError('PAYROLL_STATEMENT_EMPTY');
    return content;
  }

  private async write(
    directionId: string,
    month: BusinessDate,
    actorId: string,
    {
      statement,
      content,
    }: Pick<
      Parameters<StatementStore['addRevision']>[0],
      'statement' | 'content'
    >,
  ): Promise<string> {
    const at = this.clock.now();
    const { id, revision } = await this.store.addRevision({
      statement,
      directionId,
      month,
      content,
      actorId,
      at,
    });
    await this.store.addEvent({
      statementId: id,
      revision,
      action: statement ? 'REFRESHED' : 'FORMED',
      from: statement?.status ?? null,
      to: 'DRAFT',
      reason: null,
      actorId,
      at,
    });
    await this.audit.recordChange({
      entityType: 'PayrollStatement',
      entityId: id,
      before: statement && {
        directionId,
        month,
        revision: statement.revision,
        runId: statement.runId,
      },
      after: { directionId, month, revision, runId: content.run.id },
    });
    return id;
  }
}

/** Новую версию получает только черновик и только если экран показывал последнюю. */
function assertEditable(
  statement: StatementHead | null,
  expectedRevision: number | null,
) {
  if (statement && isLocked(statement.status))
    throw new DomainError('PAYROLL_STATEMENT_LOCKED');
  if ((statement?.revision ?? null) !== expectedRevision)
    throw new DomainError('CONCURRENT_MODIFICATION');
  if (statement && statement.status !== 'DRAFT')
    throw new DomainError('PAYROLL_STATEMENT_TRANSITION', {
      move: 'REFRESH',
      status: statement.status,
    });
}
