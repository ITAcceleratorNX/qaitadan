import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  PARAMETER_INCLUDE as include,
  auditParameters,
  presentParameters,
} from './financial-parameters-view';

export interface FinancialParameterFields {
  readonly name: string;
  readonly effectiveFrom: string;
  readonly plannedProjectsCount: number;
  readonly avgAgencyCheck: string;
  readonly taxRate: string;
  readonly monthlyAdminExpenses: string;
}

interface PreviousActiveProfile {
  id: string;
  status: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

const scaledInteger = (value: string, scale: number) => {
  const [whole, fractional = ''] = value.split('.');
  return (
    BigInt(whole ?? '0') * 10n ** BigInt(scale) +
    BigInt(fractional.padEnd(scale, '0').slice(0, scale) || '0')
  );
};

/** Общие финансовые параметры агентства: изменения публикуются через отдельную активацию. */
@Injectable()
export class FinancialParametersService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async create(
    access: AccessContext,
    fields: FinancialParameterFields,
    reason: string,
  ) {
    this.assertValues(fields);
    return this.txHost.withTransaction(async () => {
      await this.lock();
      const db = this.txHost.tx;
      const latest = await db.financialParameterSet.aggregate({
        where: { directionId: null },
        _max: { versionNo: true },
      });
      const row = await db.financialParameterSet.create({
        data: {
          name: fields.name,
          directionId: null,
          versionNo: (latest._max.versionNo ?? 0) + 1,
          effectiveFrom: businessDateToUtc(fields.effectiveFrom),
          plannedProjectsCount: fields.plannedProjectsCount,
          avgAgencyCheck: fields.avgAgencyCheck,
          taxRate: fields.taxRate,
          reason,
          createdById: access.userId,
          status: 'DRAFT',
          adminItems: { create: this.expense(fields.monthlyAdminExpenses) },
        },
        include,
      });
      const view = presentParameters(row);
      await this.audit.recordChange({
        entityType: 'FinancialParameterSet',
        entityId: row.id,
        before: null,
        after: { ...auditParameters(view), reason },
        reason,
      });
      return view;
    });
  }

  async update(
    access: AccessContext,
    id: string,
    version: number,
    fields: FinancialParameterFields,
    reason: string,
  ) {
    this.assertValues(fields);
    return this.txHost.withTransaction(async () => {
      await this.lock();
      const db = this.txHost.tx;
      const before = await db.financialParameterSet.findFirst({
        where: { id, directionId: null, status: 'DRAFT', version },
        include,
      });
      if (!before) throw new DomainError('NOT_FOUND');
      const after = await db.financialParameterSet.update({
        where: { id },
        data: {
          name: fields.name,
          effectiveFrom: businessDateToUtc(fields.effectiveFrom),
          plannedProjectsCount: fields.plannedProjectsCount,
          avgAgencyCheck: fields.avgAgencyCheck,
          taxRate: fields.taxRate,
          reason,
          version: { increment: 1 },
          adminItems: {
            deleteMany: {},
            create: this.expense(fields.monthlyAdminExpenses),
          },
        },
        include,
      });
      const oldView = presentParameters(before);
      const newView = presentParameters(after);
      await this.audit.recordChange({
        entityType: 'FinancialParameterSet',
        entityId: id,
        before: auditParameters(oldView),
        after: { ...auditParameters(newView), reason },
        reason,
      });
      return newView;
    });
  }

  async activate(access: AccessContext, id: string, reason: string) {
    return this.txHost.withTransaction(async () => {
      await this.lock();
      const db = this.txHost.tx;
      const draft = await this.findDraft(id);
      if (!draft) throw new DomainError('NOT_FOUND');
      const existing = await db.financialParameterSet.findFirst({
        where: { directionId: null, status: 'ACTIVE' },
      });
      if (existing && draft.effectiveFrom <= existing.effectiveFrom)
        throw new DomainError('CONFLICT');
      await this.assertNoArchivedPeriod(draft.effectiveFrom);
      if (existing)
        await this.archivePrevious(existing, draft.effectiveFrom, reason);
      return this.activateDraft(access, draft.id, reason);
    });
  }

  private findDraft(id: string) {
    return this.txHost.tx.financialParameterSet.findFirst({
      where: { id, directionId: null, status: 'DRAFT' },
      include,
    });
  }

  private async assertNoArchivedPeriod(effectiveFrom: Date) {
    const historicalConflict =
      await this.txHost.tx.financialParameterSet.findFirst({
        where: {
          directionId: null,
          status: 'ARCHIVED',
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: effectiveFrom } }],
        },
      });
    if (historicalConflict) throw new DomainError('CONFLICT');
  }

  private async archivePrevious(
    existing: PreviousActiveProfile,
    effectiveFrom: Date,
    reason: string,
  ) {
    const dayBefore = new Date(effectiveFrom.getTime() - 86_400_000);
    const endsOn =
      existing.effectiveTo && existing.effectiveTo < dayBefore
        ? existing.effectiveTo
        : dayBefore;
    const previous = await this.txHost.tx.financialParameterSet.update({
      where: { id: existing.id },
      data: {
        status: 'ARCHIVED',
        effectiveTo: endsOn,
        version: { increment: 1 },
      },
    });
    await this.audit.recordChange({
      entityType: 'FinancialParameterSet',
      entityId: previous.id,
      before: {
        status: existing.status,
        effectiveTo: existing.effectiveTo
          ? utcToBusinessDate(existing.effectiveTo)
          : null,
      },
      after: {
        status: previous.status,
        effectiveTo: utcToBusinessDate(endsOn),
        reason,
      },
      reason,
    });
  }

  private async activateDraft(
    access: AccessContext,
    id: string,
    reason: string,
  ) {
    const draft = await this.findDraft(id);
    if (!draft) throw new DomainError('NOT_FOUND');
    const active = await this.txHost.tx.financialParameterSet.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        approvedById: access.userId,
        approvedAt: new Date(),
        version: { increment: 1 },
      },
      include,
    });
    const view = presentParameters(active);
    await this.audit.recordChange({
      entityType: 'FinancialParameterSet',
      entityId: id,
      before: { status: draft.status, approvedById: null },
      after: {
        status: view.status,
        approvedById: access.userId,
        approvedAt: active.approvedAt,
        reason,
      },
      reason,
    });
    return view;
  }

  private async lock() {
    await this.txHost.tx
      .$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(71492031, 3)`;
  }

  private assertValues(fields: FinancialParameterFields) {
    if (scaledInteger(fields.avgAgencyCheck, 2) <= 0n)
      throw new DomainError('BAD_REQUEST');
    if (scaledInteger(fields.monthlyAdminExpenses, 2) < 0n)
      throw new DomainError('BAD_REQUEST');
    if (
      scaledInteger(fields.taxRate, 6) < 0n ||
      scaledInteger(fields.taxRate, 6) > 1_000_000n
    )
      throw new DomainError('BAD_REQUEST');
  }

  private expense(amount: string) {
    return [
      {
        name: 'Ежемесячные административные расходы',
        category: 'AGENCY_TOTAL',
        monthlyAmount: amount,
      },
    ];
  }
}
