import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { IdempotentRequests } from '../../../platform/idempotency';
import { claimVersion } from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { Clock } from '../../../platform/time/clock';
import { type PayrollRules, pickPayrollRules } from '../domain/payroll-rules';
import { PayrollRulesQuery, payrollDirection } from './payroll-rules-query';
import { PayrollChanges } from './production-payroll/payroll-changes';

const ENTITY = 'PayrollRuleSet';

export interface PayrollRulesDraft {
  readonly effectiveMonth: BusinessDate;
  readonly rules: PayrollRules;
  readonly reason: string;
}

interface StoredRules extends PayrollRules {
  readonly effectiveMonth: Date;
  readonly status: string;
}

/**
 * Версии правил зарплаты (ADR-35 п. 1). У направления один черновик, поэтому публикации
 * идут по очереди: параллельный запрос ждёт строку черновика и видит уже новую версию.
 */
@Injectable()
export class PayrollRulesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly requests: IdempotentRequests,
    private readonly query: PayrollRulesQuery,
    private readonly clock: Clock,
    private readonly changes: PayrollChanges,
  ) {}

  async create(
    access: AccessContext,
    directionId: string,
    draft: PayrollRulesDraft,
    idempotencyKey: string,
  ) {
    await this.assertAllowed(access, P.FINANCE_PARAMETERS_WRITE, directionId);
    const { id } = await this.requests.run(
      {
        actorId: access.userId,
        operation: 'payroll-rules.create',
        key: idempotencyKey,
        body: { directionId, ...draft },
      },
      () => this.insertDraft(access.userId, directionId, draft),
    );
    return this.query.version(id);
  }

  async update(
    access: AccessContext,
    id: string,
    version: number,
    draft: PayrollRulesDraft,
  ) {
    await this.assertVersionAllowed(access, P.FINANCE_PARAMETERS_WRITE, id);
    await this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await claimVersion(db.payrollRuleSet, id, version);
      await this.assertMonthOpen(draft.effectiveMonth);
      const before = await db.payrollRuleSet.findUniqueOrThrow({
        where: { id },
      });
      const after = await db.payrollRuleSet.update({
        where: { id },
        data: draftData(draft),
      });
      await this.audit.recordChange({
        entityType: ENTITY,
        entityId: id,
        before: auditState(before),
        after: auditState(after),
        reason: draft.reason,
      });
    });
    return this.query.version(id);
  }

  async publish(
    access: AccessContext,
    id: string,
    command: { readonly version: number; readonly reason: string },
    idempotencyKey: string,
  ) {
    await this.assertVersionAllowed(access, P.FINANCE_PARAMETERS_ACTIVATE, id);
    await this.requests.run(
      {
        actorId: access.userId,
        operation: 'payroll-rules.publish',
        key: idempotencyKey,
        body: { id, ...command },
      },
      () => this.publishDraft(access.userId, id, command),
    );
    return this.query.version(id);
  }

  private async insertDraft(
    actorId: string,
    directionId: string,
    draft: PayrollRulesDraft,
  ) {
    await this.assertMonthOpen(draft.effectiveMonth);
    const db = this.txHost.tx;
    const { _max } = await db.payrollRuleSet.aggregate({
      where: { directionId },
      _max: { versionNo: true },
    });
    const row = await db.payrollRuleSet.create({
      data: {
        ...draftData(draft),
        directionId,
        versionNo: (_max.versionNo ?? 0) + 1,
        createdById: actorId,
      },
    });
    await this.audit.recordChange({
      entityType: ENTITY,
      entityId: row.id,
      before: null,
      after: { directionId, ...auditState(row) },
      reason: draft.reason,
    });
    return { id: row.id };
  }

  private async publishDraft(
    actorId: string,
    id: string,
    { version, reason }: { version: number; reason: string },
  ) {
    const db = this.txHost.tx;
    await claimVersion(db.payrollRuleSet, id, version);
    const draft = await db.payrollRuleSet.findUniqueOrThrow({ where: { id } });
    await this.assertMonthOpen(utcToBusinessDate(draft.effectiveMonth));
    await this.archiveFrom(draft.directionId, draft.effectiveMonth, reason);
    const published = await db.payrollRuleSet.update({
      where: { id },
      data: {
        status: 'PUBLISHED',
        reason,
        publishedById: actorId,
        publishedAt: this.clock.now(),
      },
    });
    await this.audit.recordChange({
      entityType: ENTITY,
      entityId: id,
      before: auditState(draft),
      after: auditState(published),
      reason,
    });
    await this.changes.everywhere({
      source: 'PAYROLL_RULES',
      sourceId: id,
      directionId: draft.directionId,
    });
    return { id };
  }

  /** Новая версия заменяет опубликованные с её месяца и позже; более ранние не трогает. */
  private async archiveFrom(directionId: string, month: Date, reason: string) {
    const db = this.txHost.tx;
    const replaced = await db.payrollRuleSet.findMany({
      where: {
        directionId,
        status: 'PUBLISHED',
        effectiveMonth: { gte: month },
      },
      select: { id: true },
    });
    for (const { id } of replaced) {
      await db.payrollRuleSet.update({
        where: { id },
        data: { status: 'ARCHIVED', version: { increment: 1 } },
      });
      await this.audit.recordChange({
        entityType: ENTITY,
        entityId: id,
        before: { status: 'PUBLISHED' },
        after: { status: 'ARCHIVED' },
        reason,
      });
    }
  }

  /**
   * Правила подтверждённого месяца не меняются задним числом. FOR SHARE: подтверждение месяца
   * блокирует ту же строку, поэтому не проскочит между проверкой и публикацией.
   */
  private async assertMonthOpen(month: BusinessDate) {
    const periods = await this.txHost.tx.$queryRaw<{ locked: boolean }[]>`
      SELECT "status" <> 'OPEN' AS locked FROM "accrual_periods"
      WHERE "month" >= ${month}::date FOR SHARE`;
    if (periods.some((period) => period.locked))
      throw new DomainError('PAYROLL_RULES_MONTH_LOCKED');
  }

  private async assertVersionAllowed(
    access: AccessContext,
    permission: Permission,
    id: string,
  ) {
    const row = await this.txHost.tx.payrollRuleSet.findUnique({
      where: { id },
      select: { directionId: true },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    await this.assertAllowed(access, permission, row.directionId);
  }

  private async assertAllowed(
    access: AccessContext,
    permission: Permission,
    directionId: string,
  ) {
    const direction = await payrollDirection(
      this.txHost.tx,
      access,
      permission,
      directionId,
    );
    if (!direction.isActive)
      throw new DomainError('PRODUCTION_DIRECTION_UNAVAILABLE');
  }
}

function draftData({ effectiveMonth, rules, reason }: PayrollRulesDraft) {
  return {
    ...pickPayrollRules(rules),
    effectiveMonth: businessDateToUtc(effectiveMonth),
    reason,
  };
}

/** Причина пишется отдельным полем журнала. */
function auditState(row: StoredRules) {
  return {
    ...pickPayrollRules(row),
    status: row.status,
    effectiveMonth: utcToBusinessDate(row.effectiveMonth),
  };
}
