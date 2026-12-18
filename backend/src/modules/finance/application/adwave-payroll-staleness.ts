import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  addMonths,
  businessDateToUtc,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../platform/time/business-date';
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
  ) {}

  async markStale(directionId: string, months: readonly BusinessDate[]) {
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
