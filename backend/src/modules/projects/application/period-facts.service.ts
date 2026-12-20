import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../platform/records';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  AdwavePayrollStaleness,
  AdwaveRates,
  monthsBetween,
} from '../../finance';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';

export interface PeriodFactsFields {
  readonly version?: number;
  readonly serviceId?: string | null;
  readonly isTemporary?: boolean;
  readonly projectAmount?: string | null;
  readonly contractFixedAmount?: string | null;
  readonly kpiAmount?: string | null;
  readonly isRefund?: boolean;
  readonly terminatedOn?: string | null;
  readonly churnReason?: 'OUR_FAULT' | 'NOT_OUR_FAULT' | null;
  readonly suspendedOn?: string | null;
  readonly suspensionPrice?: string | null;
  /** Номер периода клиента, подтверждённый вручную; null — вычисляется по цепочке */
  readonly clientPeriodNo?: number | null;
  readonly reason: string;
}

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const MONEY_FIELDS = [
  'projectAmount',
  'contractFixedAmount',
  'kpiAmount',
  'suspensionPrice',
] as const;

export const loadFacts = (db: DatabaseClient, periodId: string) =>
  db.adwavePeriodFacts.findUniqueOrThrow({ where: { periodId } });
type Row = Awaited<ReturnType<typeof loadFacts>>;

function present(periodId: string, row: Row | null, editable: boolean) {
  const money = (v: { toFixed(digits: number): string } | null) =>
    v?.toFixed(2) ?? null;
  const date = (v: Date | null) => v && utcToBusinessDate(v);
  return {
    periodId,
    version: row?.version ?? 0,
    serviceId: row?.serviceId ?? null,
    isTemporary: row?.isTemporary ?? false,
    projectAmount: money(row?.projectAmount ?? null),
    contractFixedAmount: money(row?.contractFixedAmount ?? null),
    kpiAmount: money(row?.kpiAmount ?? null),
    isRefund: row?.isRefund ?? false,
    terminatedOn: date(row?.terminatedOn ?? null),
    churnReason: row?.churnReason ?? null,
    suspendedOn: date(row?.suspendedOn ?? null),
    suspensionPrice: money(row?.suspensionPrice ?? null),
    clientPeriodNo: row?.clientPeriodNo ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    editable,
  };
}

/**
 * Данные периода AdWave (ТЗ 2.1 §5): услуга, суммы договора отдельно от ставок, признаки
 * завершения и приостановки. Исходный срок периода не меняется; расторжение пишется
 * отдельно и второго проекта не создаёт. Статус оплаты клиента на подбор ставки не влияет.
 */
@Injectable()
export class PeriodFactsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly rates: AdwaveRates,
    private readonly staleness: AdwavePayrollStaleness,
    private readonly audit: AuditWriter,
  ) {}

  async get(access: AccessContext, periodId: string) {
    const period = await this.projects.period(
      access,
      periodId,
      P.PROJECT_FINANCE_READ,
    );
    await this.assertAdwave(period.projectId);
    const row = await this.txHost.tx.adwavePeriodFacts.findUnique({
      where: { periodId },
    });
    return present(periodId, row, await this.canWrite(access, periodId));
  }

  /**
   * Может ли читатель менять данные периода: право с областью (обычно «ответственный
   * в команде проекта»). Форма без права показывается только для чтения, а не падает
   * при сохранении с «Запись не найдена».
   */
  private async canWrite(access: AccessContext, periodId: string) {
    try {
      await this.projects.period(access, periodId, P.PROJECT_PERIOD_WRITE);
      return true;
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND')
        return false;
      throw error;
    }
  }

  async save(
    access: AccessContext,
    periodId: string,
    fields: PeriodFactsFields,
  ) {
    const ref = await this.projects.period(
      access,
      periodId,
      P.PROJECT_PERIOD_WRITE,
    );
    return this.locks.withProject(
      access,
      ref.projectId,
      P.PROJECT_PERIOD_WRITE,
      undefined,
      async (project) => {
        await this.assertAdwave(project.id);
        const period = await this.projects.period(
          access,
          periodId,
          P.PROJECT_PERIOD_WRITE,
        );
        const db = this.txHost.tx;
        await db.$queryRaw`SELECT 1 FROM project_periods WHERE id = ${periodId}::uuid FOR UPDATE`;
        const before = await db.adwavePeriodFacts.findUnique({
          where: { periodId },
        });
        if ((before?.version ?? 0) !== (fields.version ?? 0))
          throw new DomainError('CONCURRENT_MODIFICATION');
        for (const field of MONEY_FIELDS) {
          const value = fields[field];
          if (value != null && !MONEY.test(value))
            throw new DomainError('PERIOD_FACTS_INVALID', { field });
        }
        const inside = (date: string) =>
          date >= period.startsOn && date <= period.endsOn;
        if (fields.terminatedOn && !inside(fields.terminatedOn))
          throw new DomainError('PERIOD_TERMINATION_OUTSIDE', {
            field: 'terminatedOn',
          });
        if (fields.suspendedOn && !inside(fields.suspendedOn))
          throw new DomainError('PERIOD_FACTS_INVALID', {
            field: 'suspendedOn',
          });
        if (fields.churnReason && !fields.terminatedOn)
          throw new DomainError('PERIOD_FACTS_INVALID', {
            field: 'churnReason',
          });
        if (fields.serviceId) {
          const found = await db.service.count({
            where: {
              id: fields.serviceId,
              isActive: true,
              OR: [{ directionId: project.directionId }, { directionId: null }],
            },
          });
          if (!found)
            throw new DomainError('PERIOD_FACTS_INVALID', {
              field: 'serviceId',
            });
        }
        const date = (v: string | null | undefined) =>
          v ? businessDateToUtc(v) : null;
        const data = {
          serviceId: fields.serviceId ?? null,
          isTemporary: fields.isTemporary ?? false,
          projectAmount: fields.projectAmount ?? null,
          contractFixedAmount: fields.contractFixedAmount ?? null,
          kpiAmount: fields.kpiAmount ?? null,
          isRefund: fields.isRefund ?? false,
          terminatedOn: date(fields.terminatedOn),
          churnReason: fields.churnReason ?? null,
          suspendedOn: date(fields.suspendedOn),
          suspensionPrice: fields.suspensionPrice ?? null,
          clientPeriodNo: fields.clientPeriodNo ?? null,
          updatedById: access.userId,
        };
        const after = before
          ? await db.adwavePeriodFacts.update({
              where: { periodId },
              data: { ...data, version: { increment: 1 } },
            })
          : await db.adwavePeriodFacts.create({ data: { ...data, periodId } });
        const view = (row: Row | null) => {
          if (!row) return null;
          // Время изменения в журнале есть и так
          return {
            ...present(periodId, row, true),
            updatedAt: undefined,
            editable: undefined,
          };
        };
        await this.audit.recordChange({
          entityType: 'AdwavePeriodFacts',
          entityId: periodId,
          before: view(before),
          after: view(after) ?? {},
          reason: fields.reason,
        });
        // Данные периода входят в расчёт 2.2: черновики его месяцев устарели
        await this.staleness.markStale(
          project.directionId,
          monthsBetween(period.startsOn, period.endsOn),
        );
        return present(periodId, after, true);
      },
    );
  }

  private async assertAdwave(projectId: string) {
    const project = await this.txHost.tx.project.findUnique({
      where: { id: projectId },
      select: { directionId: true },
    });
    if (!project || !(await this.rates.applies(project.directionId)))
      throw new DomainError('NOT_FOUND');
  }
}
