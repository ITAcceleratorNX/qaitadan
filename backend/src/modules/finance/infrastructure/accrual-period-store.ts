import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  addMonths,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  AccrualPeriodStore,
  type MonthReadiness,
  type PeriodChange,
  type PeriodRow,
} from '../application/accrual-period-store';
import type { MonthSources } from '../domain/accruals/month-calculation';
import type { StoredMonthLine } from '../domain/accruals/month-preview';

const CALCULATED_KINDS = ['SALARY', 'PROJECT_RATE'] as const;
const day = utcToBusinessDate;
const decimal = (value: Prisma.Decimal | null) => value?.toFixed(2) ?? null;

export function presentPeriod(
  row: Prisma.AccrualPeriodGetPayload<object>,
): PeriodRow {
  return {
    month: day(row.month),
    status: row.status,
    version: row.version,
    confirmedById: row.confirmedById,
    confirmedAt: row.confirmedAt,
    closedById: row.closedById,
    closedAt: row.closedAt,
    reopenReason: row.reopenReason,
  };
}

/**
 * Расчётный месяц. Условия, назначения и периоды проектов читаются только на чтение:
 * импорт Projects из Finance дал бы цикл модулей (ADR-29 D1).
 */
@Injectable()
export class PrismaAccrualPeriodStore extends AccrualPeriodStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async sources(month: string): Promise<MonthSources> {
    const first = businessDateToUtc(month);
    const next = businessDateToUtc(addMonths(month, 1));
    const [salaryTerms, assignments, exceptions, confirmed] = await Promise.all(
      [
        this.txHost.tx.paymentTerm.findMany({
          where: {
            assignmentId: null,
            scheme: { in: ['FIXED', 'FIXED_PLUS_PER_PROJECT'] },
            validFrom: { lt: next },
            OR: [{ validTo: null }, { validTo: { gte: first } }],
          },
          orderBy: [{ employeeId: 'asc' }, { validFrom: 'asc' }],
        }),
        this.txHost.tx.projectAssignment.findMany({
          where: {
            projectId: { not: null },
            stage: 'CONFIRMED',
            validFrom: { lt: next },
            OR: [{ validTo: null }, { validTo: { gt: first } }],
          },
          include: {
            paymentTerm: true,
            replaces: { select: { id: true } },
            project: {
              select: {
                periods: {
                  where: { startsOn: { lt: next }, endsOn: { gte: first } },
                  select: { id: true, startsOn: true, endsOn: true },
                },
              },
            },
          },
          orderBy: [{ projectId: 'asc' }, { validFrom: 'asc' }, { id: 'asc' }],
        }),
        this.txHost.tx.workCalendarDay.findMany({
          where: { day: { gte: first, lt: next } },
        }),
        this.txHost.tx.workCalendarMonth.findUnique({
          where: { month: first },
        }),
      ],
    );
    const salaries = new Map<
      string,
      MonthSources['salaries'][number]['terms'][number][]
    >();
    for (const term of salaryTerms)
      salaries.set(term.employeeId, [
        ...(salaries.get(term.employeeId) ?? []),
        {
          id: term.id,
          currency: term.currency,
          fixedAmount: decimal(term.fixedAmount),
          validFrom: day(term.validFrom),
          validTo: term.validTo && day(term.validTo),
        },
      ]);
    return {
      month,
      calendar: {
        month,
        confirmed: confirmed !== null,
        exceptions: exceptions.map((row) => ({
          day: day(row.day),
          isWorking: row.isWorking,
        })),
      },
      salaries: [...salaries].map(([employeeId, terms]) => ({
        employeeId,
        terms,
      })),
      assignments: assignments.flatMap((row) =>
        row.projectId === null
          ? []
          : [
              {
                id: row.id,
                employeeId: row.employeeId,
                projectId: row.projectId,
                validFrom: day(row.validFrom),
                validTo: row.validTo && day(row.validTo),
                replacement: row.replaces !== null,
                term: row.paymentTerm && {
                  id: row.paymentTerm.id,
                  scheme: row.paymentTerm.scheme,
                  currency: row.paymentTerm.currency,
                  fixedAmount: decimal(row.paymentTerm.fixedAmount),
                  perProjectAmount: decimal(row.paymentTerm.perProjectAmount),
                },
                periods: (row.project?.periods ?? []).map((period) => ({
                  id: period.id,
                  startsOn: day(period.startsOn),
                  endsOn: day(period.endsOn),
                })),
              },
            ],
      ),
    };
  }

  async lock(month: string): Promise<PeriodRow> {
    const at = businessDateToUtc(month);
    await this.txHost.tx.$executeRaw`
      INSERT INTO accrual_periods (month, updated_at) VALUES (${at}::date, now())
      ON CONFLICT (month) DO NOTHING`;
    await this.txHost.tx.$queryRaw`
      SELECT 1 FROM accrual_periods WHERE month = ${at}::date FOR UPDATE`;
    return presentPeriod(
      await this.txHost.tx.accrualPeriod.findUniqueOrThrow({
        where: { month: at },
      }),
    );
  }

  async monthLines(month: string): Promise<StoredMonthLine[]> {
    const rows = await this.txHost.tx.accrual.findMany({
      where: {
        accrualMonth: businessDateToUtc(month),
        kind: { in: [...CALCULATED_KINDS] },
      },
      select: {
        id: true,
        idempotencyKey: true,
        kind: true,
        employeeId: true,
        status: true,
        amount: true,
        blockerCode: true,
        version: true,
      },
      orderBy: { idempotencyKey: 'asc' },
    });
    return rows.map((row) => ({ ...row, amount: decimal(row.amount) }));
  }

  async employeeNames(
    items: readonly {
      readonly calculated?: { readonly employeeId: string } | null;
      readonly stored?: { readonly employeeId: string } | null;
    }[],
  ) {
    const ids = [
      ...new Set(
        items.flatMap((item) => [
          ...(item.calculated ? [item.calculated.employeeId] : []),
          ...(item.stored ? [item.stored.employeeId] : []),
        ]),
      ),
    ];
    const rows = await this.txHost.tx.employee.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row.fullName]));
  }

  async readiness(month: string): Promise<MonthReadiness> {
    const accrualMonth = businessDateToUtc(month);
    const [needsReview, basisNotConfirmed] = await Promise.all([
      this.txHost.tx.accrual.count({
        where: { accrualMonth, status: 'NEEDS_REVIEW' },
      }),
      this.txHost.tx.accrual.count({
        where: {
          accrualMonth,
          kind: 'PROJECT_RATE',
          status: 'DRAFT',
          basisConfirmedAt: null,
        },
      }),
    ]);
    return { needsReview, basisNotConfirmed };
  }

  async approveDrafts(month: string, actorUserId: string, at: Date) {
    const rows = await this.txHost.tx.$queryRaw<{ id: string }[]>`
      UPDATE accruals
      SET status = 'APPROVED', approved_by_id = ${actorUserId}::uuid, approved_at = ${at},
          version = version + 1, updated_at = now()
      WHERE accrual_month = ${businessDateToUtc(month)}::date AND status = 'DRAFT'
      RETURNING id`;
    return rows.map((row) => row.id);
  }

  async cancel(id: string) {
    await this.txHost.tx.accrual.update({
      where: { id },
      data: { status: 'CANCELLED', version: { increment: 1 } },
    });
  }

  async change(month: string, change: PeriodChange) {
    const data: Prisma.AccrualPeriodUncheckedUpdateInput =
      change.status === 'OPEN'
        ? {
            status: 'OPEN',
            reopenReason: change.reopenReason,
            confirmedById: null,
            confirmedAt: null,
          }
        : change;
    return presentPeriod(
      await this.txHost.tx.accrualPeriod.update({
        where: { month: businessDateToUtc(month) },
        data: { ...data, version: { increment: 1 } },
      }),
    );
  }
}
