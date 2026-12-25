import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import { IdempotentRequests } from '../../../../platform/idempotency';
import { utcToBusinessDate } from '../../../../platform/time/business-date';
import { Clock } from '../../../../platform/time/clock';
import {
  isPayable,
  statementBlockers,
  type StatementLine,
  type StatementMove,
  statementMove,
} from '../../domain/payroll-statement';
import { FinanceMetrics } from '../finance-metrics';
import { PayrollRunStore } from '../production-payroll/payroll-run-store';
import {
  PayrollRunsService,
  RUN_TRANSACTION,
} from '../production-payroll/payroll-runs.service';
import { accessibleStatement, MOVE_PERMISSION } from './statement-access';
import { StatementClosing } from './statement-closing';
import { StatementContents } from './statement-content';
import { StatementDecisions } from './statement-decisions';
import { SelfApproval } from './statement-self-approval';
import { type StatementHead, StatementStore } from './statement-store';

export interface StatementMoveRequest {
  /** Номер изменения ведомости на экране: решение принимают по тому, что видели. */
  readonly version: number;
  readonly comment?: string;
  readonly idempotencyKey: string;
}

/**
 * Решения по ведомости целиком (ТЗ 3.3 §3): отправить, вернуть, утвердить, закрыть. Отправка и
 * утверждение сначала обновляют расчёт, поэтому устаревшая сумма не пройдёт, даже если очередь
 * правок ещё не разобрана.
 */
@Injectable()
export class StatementMovesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly requests: IdempotentRequests,
    private readonly runStore: PayrollRunStore,
    private readonly runs: PayrollRunsService,
    private readonly contents: StatementContents,
    private readonly store: StatementStore,
    private readonly decisions: StatementDecisions,
    private readonly selfApproval: SelfApproval,
    private readonly closing: StatementClosing,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
    private readonly metrics: FinanceMetrics,
  ) {}

  async move(
    access: AccessContext,
    id: string,
    move: StatementMove,
    { idempotencyKey, version, comment }: StatementMoveRequest,
  ): Promise<void> {
    const { directionId, month } = await accessibleStatement(
      this.txHost.tx,
      access,
      MOVE_PERMISSION[move],
      id,
    );
    const { outcome } = await this.txHost.withTransaction(RUN_TRANSACTION, () =>
      this.requests.run(
        {
          actorId: access.userId,
          operation: 'payroll-statement-move',
          key: idempotencyKey,
          body: { id, move, version, comment: comment ?? null },
        },
        async () => {
          await this.runStore.lockDirection(directionId);
          const statement = await this.store.lock(
            directionId,
            utcToBusinessDate(month),
          );
          if (statement?.version !== version)
            throw new DomainError('CONCURRENT_MODIFICATION');
          const done = await this.perform(access, statement, move, comment);
          return { outcome: done ? 'DONE' : 'OUTDATED' };
        },
      ),
    );
    // Обновлённый расчёт и возврат в черновик уже сохранены: откатывать их не нужно
    if (outcome === 'OUTDATED')
      throw new DomainError('PAYROLL_STATEMENT_OUTDATED');
    this.metrics.productionStatement(move);
  }

  /** false — пока ведомость смотрели, данные изменились. */
  private async perform(
    access: AccessContext,
    statement: StatementHead,
    move: StatementMove,
    comment: string | undefined,
  ): Promise<boolean> {
    const { to, event } = statementMove(move, statement.status);
    if (move === 'SUBMIT' || move === 'APPROVE') {
      const lines = await this.readyLines(statement, access.userId);
      if (!lines) return false;
      // Начисления — раньше статуса: утверждённая ведомость закрывает их месяц
      if (move === 'APPROVE') await this.approve(access, statement, lines);
    }
    const carried =
      move === 'CLOSE' ? await this.closing.close(statement) : null;
    await this.decisions.record(statement, {
      action: event,
      to,
      reason: comment ?? carried,
      actorId: access.userId,
    });
    return true;
  }

  private async readyLines(
    { directionId, month, contentHash }: StatementHead,
    actorId: string,
  ): Promise<readonly StatementLine[] | null> {
    await this.runs.refresh({ directionId, actorId, trigger: 'AUTO' });
    const content = await this.contents.build(directionId, month);
    if (content?.hash !== contentHash) return null;
    const mismatches = await this.contents.mismatches(content.lines);
    const blockers = statementBlockers({
      isCurrent: true,
      totals: content.totals,
      mismatchCount: mismatches.length,
    });
    if (blockers.length)
      throw new DomainError('PAYROLL_STATEMENT_BLOCKED', { blockers });
    return content.lines;
  }

  private async approve(
    { userId }: AccessContext,
    statement: StatementHead,
    lines: readonly StatementLine[],
  ): Promise<void> {
    const { id } = statement;
    if (await this.selfApproval.isForbidden(statement, userId))
      throw new DomainError('PAYROLL_STATEMENT_SELF_APPROVAL');
    const accrualIds = lines
      .filter((line) => isPayable(line) && line.amount !== null)
      .flatMap(({ accrualId }) => accrualId ?? []);
    const approved = await this.store.approveAccruals(id, accrualIds, {
      actorId: userId,
      at: this.clock.now(),
    });
    // Часть строк забрала другая ведомость: частично утвердить нельзя
    if (approved.length !== accrualIds.length)
      throw new DomainError('PAYROLL_PART_ALREADY_COUNTED');
    for (const { id: accrualId, from } of approved)
      await this.audit.record({
        action: 'STATUS_CHANGE',
        entityType: 'Accrual',
        entityId: accrualId,
        changes: {
          status: { from, to: 'APPROVED' },
          statementId: { from: null, to: id },
        },
      });
  }
}
