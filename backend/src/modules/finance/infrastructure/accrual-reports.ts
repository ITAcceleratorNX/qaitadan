import { AccrualKind, Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import {
  AccrualReports,
  type AccrualComparisonFilter,
  type ComparisonAmounts,
} from '../application/accrual-reports';
import type { AccrualFilter } from '../application/finance-query';
import type { CsvAccrual } from '../domain/accruals/accrual-csv';
import { ACCRUAL_INCLUDE, accrualWhere, kzt } from './accrual-where';

type Sums = { count: number; sum: Prisma.Decimal };
const ZERO: Sums = { count: 0, sum: new Prisma.Decimal(0) };

function amounts(current: Sums, base: Sums): ComparisonAmounts {
  return {
    count: current.count,
    amountKzt: kzt(current.sum),
    baseCount: base.count,
    baseAmountKzt: kzt(base.sum),
    deltaKzt: kzt(current.sum.minus(base.sum)),
  };
}

@Injectable()
export class PrismaAccrualReports extends AccrualReports {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  /** Суммы месяца по видам; отменённые строки — только если их выбрали фильтром. */
  private async byKind(access: AccessContext, filter: AccrualFilter) {
    const groups = await this.txHost.tx.accrual.groupBy({
      by: ['kind'],
      where: {
        AND: [
          accrualWhere(access, filter),
          filter.status ? {} : { status: { not: 'CANCELLED' } },
        ],
      },
      _count: { _all: true },
      _sum: { amountKzt: true },
    });
    return new Map<string, Sums>(
      groups.map((group) => [
        group.kind,
        {
          count: group._count._all,
          sum: group._sum.amountKzt ?? new Prisma.Decimal(0),
        },
      ]),
    );
  }

  async comparison(access: AccessContext, filter: AccrualComparisonFilter) {
    const { month, baseMonth, ...rest } = filter;
    const [current, base] = await Promise.all([
      this.byKind(access, { ...rest, accrualMonth: month }),
      this.byKind(access, { ...rest, accrualMonth: baseMonth }),
    ]);
    // Порядок видов — как в справочнике значений
    const kinds = Object.values(AccrualKind).filter(
      (kind) => current.has(kind) || base.has(kind),
    );
    const total = (map: Map<string, Sums>): Sums =>
      [...map.values()].reduce(
        (sum, item) => ({
          count: sum.count + item.count,
          sum: sum.sum.plus(item.sum),
        }),
        ZERO,
      );
    return {
      month,
      baseMonth,
      rows: kinds.map((kind) => ({
        kind,
        ...amounts(current.get(kind) ?? ZERO, base.get(kind) ?? ZERO),
      })),
      total: amounts(total(current), total(base)),
    };
  }

  async exportRows(
    access: AccessContext,
    filter: AccrualFilter,
    limit: number,
  ): Promise<CsvAccrual[]> {
    const rows = await this.txHost.tx.accrual.findMany({
      where: accrualWhere(access, filter),
      include: ACCRUAL_INCLUDE,
      orderBy: [
        { accrualMonth: 'desc' },
        { employee: { fullName: 'asc' } },
        { id: 'asc' },
      ],
      take: limit,
    });
    return rows.map((row) => ({
      accrualMonth: utcToBusinessDate(row.accrualMonth),
      employeeName: row.employee.fullName,
      projectName: row.project?.name ?? null,
      kind: row.kind,
      status: row.status,
      amount: row.amount?.toFixed(2) ?? null,
      currency: row.currency,
      amountKzt: row.amountKzt?.toFixed(2) ?? null,
      blockerCode: row.blockerCode,
      // Расчёт — по направлению строки, как в детализации
      calculation: access.allows(
        P.ACCRUAL_BASIS_READ,
        row.project?.directionId ?? null,
        { SELF: row.employeeId === access.employeeId },
      )
        ? {
            quantity: row.quantity?.toString() ?? null,
            unitRate: row.unitRate?.toFixed(2) ?? null,
            factor: row.factor?.toString() ?? null,
            workingDays: row.workingDays,
            monthWorkingDays: row.monthWorkingDays,
            formulaVersion: row.formulaVersion,
            basisConfirmedAt: row.basisConfirmedAt?.toISOString() ?? null,
          }
        : null,
    }));
  }
}
