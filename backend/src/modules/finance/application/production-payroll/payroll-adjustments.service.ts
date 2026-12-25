import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import { IdempotentRequests } from '../../../../platform/idempotency';
import {
  type BusinessDate,
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';
import { adjustment } from '../../domain/accruals/adjustment';
import { AdjustmentStore } from '../accrual-adjustments.service';
import { AccrualStore, type StoredAccrual } from '../accrual-store';
import { payrollDirection } from '../payroll-rules-query';
import {
  type AccrualTarget,
  StatementLocks,
} from '../payroll-statement/statement-locks';
import { PayrollChanges } from './payroll-changes';

export interface PayrollAdjustmentInput {
  readonly directionId: string;
  /** Открытый месяц, в котором поправка войдёт в сумму. */
  readonly month: BusinessDate;
  readonly employeeId: string;
  /** Исходная строка; null — общая поправка сотрудника. */
  readonly accrualId: string | null;
  /** Со знаком; у строки — в её валюте, у общей поправки — в тенге. */
  readonly amount: string;
  readonly reason: string;
}

/**
 * Поправки расчёта Production (ADR-36 п. 8): сумму и причину вносит человек, расчёт учитывает её
 * готовой. Утверждённая строка не меняется, исправление попадает в открытый месяц.
 */
@Injectable()
export class PayrollAdjustmentsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly requests: IdempotentRequests,
    private readonly accruals: AccrualStore,
    private readonly adjustments: AdjustmentStore,
    private readonly changes: PayrollChanges,
    private readonly locks: StatementLocks,
    private readonly audit: AuditWriter,
  ) {}

  async create(
    access: AccessContext,
    {
      idempotencyKey,
      ...input
    }: PayrollAdjustmentInput & {
      readonly idempotencyKey: string;
    },
  ) {
    await payrollDirection(
      this.txHost.tx,
      access,
      P.ACCRUAL_ADJUST,
      input.directionId,
    );
    const { id } = await this.requests.run(
      {
        actorId: access.userId,
        operation: 'payroll-adjustment',
        key: idempotencyKey,
        body: input,
      },
      async () => ({ id: await this.write(access.userId, input) }),
    );
    return this.view(id);
  }

  /** Ошибочную поправку снимают, пока месяц открыт; запись остаётся в истории. */
  async cancel(
    access: AccessContext,
    id: string,
    { version, reason }: { readonly version: number; readonly reason: string },
  ) {
    await this.txHost.withTransaction(async () => {
      const row = await this.txHost.tx.accrual.findFirst({
        where: { id, kind: 'ADJUSTMENT' },
        select: {
          accrualMonth: true,
          employeeId: true,
          projectId: true,
          project: { select: { directionId: true } },
          employee: { select: { directions: true } },
          adjusts: { select: { kind: true } },
        },
      });
      const directions = row?.project
        ? [row.project.directionId]
        : row?.employee.directions.map(({ directionId }) => directionId);
      if (
        !row ||
        !directions?.some((directionId) =>
          access.allows(P.ACCRUAL_ADJUST, directionId, {}),
        )
      )
        throw new DomainError('NOT_FOUND');
      await this.assertOpen(utcToBusinessDate(row.accrualMonth), {
        ...row,
        toSalary: row.adjusts?.kind === 'SALARY',
      });
      await this.accruals.claim(id, version);
      const before = await this.accruals.findById(id);
      if (before?.status !== 'DRAFT')
        throw new DomainError('CONCURRENT_MODIFICATION');
      const after = await this.accruals.cancel(id);
      await this.changed(before, after, reason, row.projectId ?? undefined);
    });
    return this.view(id);
  }

  private async write(
    actorUserId: string,
    {
      directionId,
      month,
      employeeId,
      accrualId,
      ...input
    }: PayrollAdjustmentInput,
  ): Promise<string> {
    const first = firstDayOfMonth(month);
    const line = await this.assertRecipient(
      directionId,
      first,
      employeeId,
      accrualId,
    );
    await this.assertOpen(first, {
      employeeId,
      projectId: line?.projectId ?? null,
      toSalary: line?.kind === 'SALARY',
    });
    const { amount, reason } = input;
    const after = accrualId
      ? await this.adjustLine(accrualId, first, input, actorUserId)
      : await this.adjustments.createGeneral({
          employeeId,
          month: first,
          amount,
          reason,
          actorUserId,
        });
    const source = await this.txHost.tx.accrual.findUniqueOrThrow({
      where: { id: after.id },
      select: { projectId: true },
    });
    await this.changed(
      null,
      { ...after, adjustsAccrualId: accrualId },
      reason,
      source.projectId ?? undefined,
    );
    return after.id;
  }

  private async adjustLine(
    accrualId: string,
    month: BusinessDate,
    { amount, reason }: Pick<PayrollAdjustmentInput, 'amount' | 'reason'>,
    actorUserId: string,
  ) {
    const source = await this.adjustments.lockSource(accrualId);
    if (!source) throw new DomainError('NOT_FOUND');
    const amounts = adjustment(source, amount, { draftsOf: month });
    if (typeof amounts === 'string') throw new DomainError(amounts);
    return this.adjustments.create(
      accrualId,
      month,
      amounts,
      reason,
      actorUserId,
    );
  }

  /**
   * Человек и строка — из этого направления: право на другое поправку не открывает. Возвращает
   * исходную строку, если она есть.
   */
  private async assertRecipient(
    directionId: string,
    month: BusinessDate,
    employeeId: string,
    accrualId: string | null,
  ) {
    const db = this.txHost.tx;
    const member = { directions: { some: { directionId } } };
    if (accrualId) {
      const line = await db.accrual.findFirst({
        where: {
          id: accrualId,
          employeeId,
          OR: [
            { project: { directionId } },
            { projectId: null, employee: member },
          ],
        },
        select: { projectId: true, kind: true },
      });
      if (!line) throw new DomainError('NOT_FOUND');
      return line;
    }
    const recipient = await db.employee.findFirst({
      where: {
        id: employeeId,
        OR: [
          member,
          {
            payrollLines: {
              some: {
                run: {
                  directionId,
                  month: businessDateToUtc(month),
                  status: 'ACTIVE',
                },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    if (!recipient) throw new DomainError('PAYROLL_RECIPIENT_UNAVAILABLE');
    return null;
  }

  /** Блокирует месяц до конца транзакции: идущий расчёт и подтверждение ждут поправку. */
  private async assertOpen(
    month: BusinessDate,
    target: AccrualTarget,
  ): Promise<void> {
    if ((await this.accruals.lockMonth(month)) !== 'OPEN')
      throw new DomainError('ACCRUAL_PERIOD_CLOSED');
    await this.locks.assertOpen(month, target);
  }

  private async changed(
    before: StoredAccrual | null,
    after: StoredAccrual & { readonly adjustsAccrualId?: string | null },
    reason: string,
    projectId: string | undefined,
  ): Promise<void> {
    await this.audit.recordChange({
      entityType: 'Accrual',
      entityId: after.id,
      before,
      after,
      reason,
    });
    const change = {
      source: 'ADJUSTMENT',
      sourceId: after.id,
      employeeId: after.employeeId,
    } as const;
    await (projectId
      ? this.changes.inProject({ ...change, projectId })
      : this.changes.ofEmployee(change));
  }

  private async view(id: string) {
    const row = await this.txHost.tx.accrual.findUniqueOrThrow({
      where: { id },
      include: { createdBy: { select: { fullName: true } } },
    });
    return {
      id: row.id,
      month: utcToBusinessDate(row.accrualMonth),
      employeeId: row.employeeId,
      accrualId: row.adjustsAccrualId,
      status: row.status,
      currency: row.currency,
      amount: row.amount?.toFixed(2) ?? '0.00',
      reason: row.comment ?? '',
      createdByName: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
      version: row.version,
    };
  }
}
