import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  addDays,
  addMonths,
  businessDateToUtc,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import type { Tier } from '../domain/adwave-scheme';

const day = utcToBusinessDate;
const money = (value: { toString(): string } | null) =>
  value == null ? null : value.toString();

/** Параметры закреплённой ставки (снимок 2.1): компоненты, шкала, шаг бонуса. */
export interface RateParameters {
  readonly grade?: string | null;
  readonly bonusStep?: number | null;
  readonly components?: readonly {
    code: string;
    state: 'SET' | 'NOT_APPLICABLE' | 'NEEDS_CLARIFICATION';
    amount?: string | null;
    percent?: string | null;
    serviceId?: string | null;
  }[];
  readonly tiers?: readonly Tier[];
}

/**
 * Исходные данные расчёта месяца AdWave одним снимком: периоды, пересекающие месяц, их
 * данные и цепочки клиентов, подтверждённые назначения с закреплёнными ставками, оценки,
 * поправки, остатки и исключения календаря. Только чтение.
 */
@Injectable()
export class AdwavePayrollSources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async load(directionId: string, month: BusinessDate) {
    const db = this.txHost.tx;
    const first = businessDateToUtc(month);
    const last = businessDateToUtc(addDays(addMonths(month, 1), -1));
    const periods = await db.projectPeriod.findMany({
      where: {
        project: { directionId },
        startsOn: { lte: last },
        endsOn: { gte: first },
      },
      select: {
        id: true,
        projectId: true,
        startsOn: true,
        endsOn: true,
        previousPeriodId: true,
        adwaveFacts: true,
        project: { select: { clientId: true, name: true } },
      },
      orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
    });
    const periodIds = periods.map((p) => p.id);
    const projectIds = [...new Set(periods.map((p) => p.projectId))];
    const clientIds = [...new Set(periods.map((p) => p.project.clientId))];
    const earliest = periods.at(0)?.startsOn ?? first;
    const [chain, assignments, rates, evaluations, tiktok] = await Promise.all([
      this.clientPeriods(directionId, clientIds),
      db.projectAssignment.findMany({
        where: {
          projectId: { in: projectIds },
          stage: 'CONFIRMED',
          validFrom: { lte: last },
          OR: [{ validTo: null }, { validTo: { gt: earliest } }],
        },
        select: {
          id: true,
          projectId: true,
          employeeId: true,
          projectRoleId: true,
          validFrom: true,
          validTo: true,
          sharePercent: true,
          employee: { select: { fullName: true } },
          projectRole: { select: { code: true, name: true } },
        },
        orderBy: [{ validFrom: 'asc' }, { id: 'asc' }],
      }),
      db.adwaveAssignmentRate.findMany({
        where: { periodId: { in: periodIds } },
        select: {
          assignmentId: true,
          periodId: true,
          rateGrade: true,
          employeeGrade: true,
          source: true,
          employeeTermId: true,
          originAssignmentId: true,
          parameters: true,
        },
      }),
      db.adwaveQualityEvaluation.findMany({
        where: { periodId: { in: periodIds } },
      }),
      this.tiktokServices(directionId),
    ]);
    return {
      periods: periods.map((p) => ({
        id: p.id,
        projectId: p.projectId,
        projectName: p.project.name,
        clientId: p.project.clientId,
        startsOn: day(p.startsOn),
        endsOn: day(p.endsOn),
        facts: p.adwaveFacts && {
          serviceId: p.adwaveFacts.serviceId,
          isTemporary: p.adwaveFacts.isTemporary,
          projectAmount: money(p.adwaveFacts.projectAmount),
          kpiAmount: money(p.adwaveFacts.kpiAmount),
          isRefund: p.adwaveFacts.isRefund,
          terminatedOn:
            p.adwaveFacts.terminatedOn && day(p.adwaveFacts.terminatedOn),
          suspendedOn:
            p.adwaveFacts.suspendedOn && day(p.adwaveFacts.suspendedOn),
          churnReason: p.adwaveFacts.churnReason,
          version: p.adwaveFacts.version,
        },
      })),
      clientPeriods: chain,
      assignments: assignments.map((a) => ({
        id: a.id,
        projectId: a.projectId,
        employeeId: a.employeeId,
        employeeName: a.employee.fullName,
        projectRoleId: a.projectRoleId,
        roleCode: a.projectRole.code,
        roleName: a.projectRole.name,
        validFrom: day(a.validFrom),
        /** Последний день участия включительно: valid_to назначения в срок не входит */
        lastDay: a.validTo ? addDays(day(a.validTo), -1) : null,
        sharePercent: a.sharePercent.toString(),
      })),
      rates: rates.map((r) => ({
        ...r,
        parameters: (r.parameters ?? {}) as RateParameters,
      })),
      evaluations,
      tiktokServiceIds: tiktok,
    };
  }

  /** Все периоды клиентов направления: номер периода ведётся по ID клиента. */
  private async clientPeriods(directionId: string, clientIds: string[]) {
    const rows = await this.txHost.tx.projectPeriod.findMany({
      where: { project: { directionId, clientId: { in: clientIds } } },
      select: {
        id: true,
        startsOn: true,
        endsOn: true,
        previousPeriodId: true,
        adwaveFacts: { select: { clientPeriodNo: true } },
        project: { select: { clientId: true } },
      },
    });
    return rows.map((r) => ({
      periodId: r.id,
      clientId: r.project.clientId,
      startsOn: day(r.startsOn),
      endsOn: day(r.endsOn),
      previousPeriodId: r.previousPeriodId,
      confirmedNo: r.adwaveFacts?.clientPeriodNo ?? null,
    }));
  }

  /** Услуги «Таргет + ТикТок» направления: те, к которым привязана доплата TikTok. */
  private async tiktokServices(directionId: string) {
    const db = this.txHost.tx;
    const [components, values] = await Promise.all([
      db.adwavePayComponent.findMany({
        where: {
          code: 'TIKTOK',
          serviceId: { not: null },
          scheme: { directionId },
        },
        select: { serviceId: true },
      }),
      db.adwaveEmployeeTermValue.findMany({
        where: {
          code: 'TIKTOK',
          serviceId: { not: null },
          term: { directionId },
        },
        select: { serviceId: true },
      }),
    ]);
    return new Set(
      [...components, ...values].flatMap((r) =>
        r.serviceId ? [r.serviceId] : [],
      ),
    );
  }

  /** Поправки и штрафы направления с целевым месяцем не раньше расчётного. */
  adjustments(directionId: string, month: BusinessDate) {
    return this.txHost.tx.adwavePayAdjustment.findMany({
      where: { directionId, targetMonth: { gte: businessDateToUtc(month) } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** Переносы закрытых месяцев на этот месяц (ТЗ 2.3–2.4): закреплённые суммы частей. */
  carryovers(directionId: string, month: BusinessDate) {
    return this.txHost.tx.adwavePayrollCarryover.findMany({
      where: { directionId, targetMonth: businessDateToUtc(month) },
      orderBy: [{ periodId: 'asc' }, { assignmentId: 'asc' }],
    });
  }

  openingBalances(directionId: string, month: BusinessDate) {
    return this.txHost.tx.adwaveOpeningBalance.findMany({
      where: { directionId, month: businessDateToUtc(month) },
    });
  }

  /** Исключения производственного календаря на отрезке (для рабочего режима). */
  calendarExceptions(from: BusinessDate, to: BusinessDate) {
    return this.txHost.tx.workCalendarDay.findMany({
      where: {
        day: { gte: businessDateToUtc(from), lte: businessDateToUtc(to) },
      },
      select: { day: true, isWorking: true },
    });
  }

  /** Был ли уже запуск за предыдущие месяцы: на первом запуске нужен входящий остаток. */
  async hasEarlierRun(directionId: string, month: BusinessDate) {
    return (
      (await this.txHost.tx.adwavePayrollRun.count({
        where: { directionId, month: { lt: businessDateToUtc(month) } },
      })) > 0
    );
  }
}
