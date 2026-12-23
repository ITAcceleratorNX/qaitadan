import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  addMonths,
  businessDateToUtc,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { RequestContext } from '../../../platform/context/request-context';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import type { Tier } from '../domain/adwave-scheme';

/** Месяцы с первого по последний день отрезка: первые числа месяцев. */
export function monthsBetween(from: BusinessDate, to: BusinessDate) {
  const months: BusinessDate[] = [];
  for (
    let month = firstDayOfMonth(from);
    month <= to;
    month = addMonths(month, 1)
  )
    months.push(month);
  return months;
}

/**
 * Отметка «Нужен пересчёт» (ТЗ 2.2 §7): после сохранения оценки, поправки или остатка
 * действующие черновики затронутых месяцев помечаются устаревшими. Сумм не меняет.
 */
@Injectable()
export class AdwavePayrollStaleness {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly clock: Clock,
    private readonly context: RequestContext,
  ) {}

  /**
   * Месяц открыт для расчёта и поправок: период начислений не подтверждён, а ведомость
   * AdWave не утверждена и не закрыта (ТЗ 2.3–2.4 §2). Иначе — только чтение.
   */
  async assertMonthOpen(directionId: string, month: BusinessDate) {
    const [period, statement] = await Promise.all([
      this.txHost.tx.accrualPeriod.findUnique({
        where: { month: businessDateToUtc(month) },
        select: { status: true },
      }),
      this.txHost.tx.adwavePayrollStatement.findUnique({
        where: {
          directionId_month: { directionId, month: businessDateToUtc(month) },
        },
        select: { status: true },
      }),
    ]);
    if (
      (period && period.status !== 'OPEN') ||
      statement?.status === 'APPROVED' ||
      statement?.status === 'CLOSED'
    )
      throw new DomainError('ADWAVE_PAYROLL_MONTH_LOCKED');
  }

  /**
   * Исходные данные изменились: ведомость этих месяцев снимается с проверки и
   * возвращается в черновик с отметкой «Нужен пересчёт» (ТЗ 2.3–2.4 §2).
   */
  async withdrawFromReview(
    directionId: string,
    months: readonly BusinessDate[],
    reason: string,
    author?: string,
  ) {
    const actorId = this.context.actorUserId ?? author;
    if (months.length === 0 || !actorId) return;
    const db = this.txHost.tx;
    const rows = await db.adwavePayrollStatement.findMany({
      where: {
        directionId,
        month: { in: months.map(businessDateToUtc) },
        status: 'ON_REVIEW',
      },
      select: { id: true, revision: true },
    });
    for (const row of rows) {
      await db.adwavePayrollStatement.update({
        where: { id: row.id },
        data: { status: 'DRAFT', version: { increment: 1 } },
      });
      await db.adwavePayrollStatementEvent.create({
        data: {
          statementId: row.id,
          revision: row.revision,
          fromStatus: 'ON_REVIEW',
          toStatus: 'DRAFT',
          actorId,
          reason,
        },
      });
    }
  }

  /** what — что изменилось, для журнала ведомости; author — автор фоновой правки. */
  async markStale(
    directionId: string,
    months: readonly BusinessDate[],
    what?: string,
    author?: string,
  ) {
    if (months.length === 0) return [];
    await this.txHost.tx.adwavePayrollRun.updateMany({
      where: {
        directionId,
        month: { in: months.map(businessDateToUtc) },
        status: { not: 'SUPERSEDED' },
        staleAt: null,
      },
      data: { staleAt: this.clock.now(), version: { increment: 1 } },
    });
    await this.withdrawFromReview(
      directionId,
      months,
      `Нужен пересчёт: после расчёта изменились исходные данные${what ? ` (${what})` : ''}`,
      author,
    );
    return [...months];
  }

  /** Шкала качества из закреплённой ставки назначения на период (только чтение). */
  async qualityTiers(periodId: string) {
    const rows = await this.txHost.tx.adwaveAssignmentRate.findMany({
      where: { periodId },
      select: { assignmentId: true, parameters: true },
    });
    return new Map(
      rows.map((row) => {
        const params = row.parameters as { tiers?: Tier[] } | null;
        return [row.assignmentId, params?.tiers ?? []] as const;
      }),
    );
  }
}
