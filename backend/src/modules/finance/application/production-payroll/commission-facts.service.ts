import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
} from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import { BusinessCalendar } from '../../../../platform/time/business-calendar';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate as day,
} from '../../../../platform/time/business-date';
import { PayrollChanges } from './payroll-changes';
import { PayrollMonthSources } from './payroll-month-sources';

export interface CommissionFactsInput {
  /** Номер версии, которую видел пользователь; null — фактов ещё не было. */
  readonly expectedVersion: number | null;
  readonly clientPaidOn: BusinessDate | null;
  /** База комиссии в тенге; null — ещё не подтверждена. */
  readonly baseAmount: string | null;
  readonly reason: string;
}

/**
 * Факты комиссии договорного периода (ТЗ 3.2 §5): день оплаты клиента и база. Сумма договора —
 * только подсказка, поэтому базу подтверждает финансист. Версии добавляются, прежние остаются.
 */
@Injectable()
export class CommissionFactsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly sources: PayrollMonthSources,
    private readonly changes: PayrollChanges,
    private readonly audit: AuditWriter,
    private readonly calendar: BusinessCalendar,
  ) {}

  async view(access: AccessContext, periodId: string) {
    const period = await this.period(access, P.ACCRUAL_BASIS_READ, periodId);
    const versions = await this.versions(periodId);
    return {
      projectPeriodId: period.id,
      projectId: period.projectId,
      projectName: period.project.name,
      startsOn: day(period.startsOn),
      endsOn: day(period.endsOn),
      contractAmount: await this.sources.contractAmount(periodId),
      current: versions[0] ?? null,
      versions,
    };
  }

  async confirm(
    access: AccessContext,
    periodId: string,
    { expectedVersion, clientPaidOn, baseAmount, reason }: CommissionFactsInput,
  ) {
    if (clientPaidOn && clientPaidOn > this.calendar.today())
      throw new DomainError('COMMISSION_PAID_IN_FUTURE');
    await this.txHost.withTransaction(async () => {
      const { projectId } = await this.period(
        access,
        P.ACCRUAL_CALCULATE,
        periodId,
      );
      const [previous] = await this.versions(periodId);
      if ((previous?.versionNo ?? null) !== expectedVersion)
        throw new DomainError('CONCURRENT_MODIFICATION');
      // Одновременную вторую запись отклонит UNIQUE (период, номер версии)
      const { id } = await this.txHost.tx.commissionConfirmation.create({
        data: {
          projectId,
          projectPeriodId: periodId,
          versionNo: (expectedVersion ?? 0) + 1,
          clientPaidOn: clientPaidOn && businessDateToUtc(clientPaidOn),
          baseAmount,
          reason,
          createdById: access.userId,
        },
      });
      await this.audit.recordChange({
        entityType: 'CommissionConfirmation',
        entityId: id,
        before: previous ? facts(previous) : null,
        after: { projectPeriodId: periodId, clientPaidOn, baseAmount },
        reason,
      });
      await this.changes.inProject({
        source: 'COMMISSION',
        sourceId: id,
        projectId,
        actorId: access.userId,
      });
    });
    return this.view(access, periodId);
  }

  /** Чужой и несуществующий период отвечают одинаково. */
  private async period(
    access: AccessContext,
    permission: Permission,
    id: string,
  ) {
    const period = await this.txHost.tx.projectPeriod.findFirst({
      where: { id, project: { direction: { adwavePay: false } } },
      select: {
        id: true,
        projectId: true,
        startsOn: true,
        endsOn: true,
        project: { select: { name: true, directionId: true } },
      },
    });
    if (!period || !access.allows(permission, period.project.directionId, {}))
      throw new DomainError('NOT_FOUND');
    return period;
  }

  private async versions(projectPeriodId: string) {
    const rows = await this.txHost.tx.commissionConfirmation.findMany({
      where: { projectPeriodId },
      include: { createdBy: { select: { fullName: true } } },
      orderBy: { versionNo: 'desc' },
    });
    return rows.map((row) => ({
      versionNo: row.versionNo,
      clientPaidOn: row.clientPaidOn && day(row.clientPaidOn),
      baseAmount: row.baseAmount?.toFixed(2) ?? null,
      reason: row.reason,
      createdByName: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}

const facts = ({
  clientPaidOn,
  baseAmount,
}: Pick<CommissionFactsInput, 'clientPaidOn' | 'baseAmount'>) => ({
  clientPaidOn,
  baseAmount,
});
