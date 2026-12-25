import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  addDays,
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
import type { ProjectRateTerm } from '../domain/accruals/project-rate-line';
import { boundedSegments, segmentsWithin } from '../domain/term-segments';
import type { StoredMonthLine } from '../domain/accruals/month-preview';

const CALCULATED_KINDS = ['SALARY', 'PROJECT_RATE'] as const;
const day = utcToBusinessDate;
const decimal = (value: Prisma.Decimal | null) => value?.toFixed(2) ?? null;

type AssignmentWithTerms = Prisma.ProjectAssignmentGetPayload<{
  include: { terms: { include: { paymentTerm: true } } };
}>;
/**
 * Условия назначения в этом месяце. Ставка следующего месяца на него не влияет; у месяца с
 * двумя отрезками берётся последний, а строка ждёт расчёта Production.
 */
function monthTerm(row: AssignmentWithTerms, month: string) {
  const segments = segmentsWithin(
    boundedSegments(
      {
        validFrom: day(row.validFrom),
        validTo: row.validTo && day(row.validTo),
      },
      row.terms.map((term) => ({ ...term, validFrom: day(term.validFrom) })),
    ),
    month,
    addDays(addMonths(month, 1), -1),
  );
  const last = segments.at(-1);
  const id = last?.paymentTermId;
  const term = row.terms.find((segment) => segment.paymentTermId === id);
  return {
    term: term?.paymentTerm ? rateTerm(term.paymentTerm) : null,
    segmentFrom: last?.validFrom ?? day(row.validFrom),
    termsChanged: new Set(segments.map((s) => s.paymentTermId)).size > 1,
  };
}
const rateTerm = (
  term: Prisma.PaymentTermGetPayload<object>,
): ProjectRateTerm => ({
  id: term.id,
  scheme: term.scheme,
  currency: term.currency,
  fixedAmount: decimal(term.fixedAmount),
  perProjectAmount: decimal(term.perProjectAmount),
  rateBasis: term.rateBasis,
  payPercentSource: term.payPercentSource,
});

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
    const [salaryTerms, assignments, adwaveLeads] = await Promise.all([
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
          // Проекты AdWave считает только расчёт 2.2: без двойного начисления
          project: { direction: { adwavePay: false } },
          stage: 'CONFIRMED',
          validFrom: { lt: next },
          OR: [{ validTo: null }, { validTo: { gt: first } }],
        },
        include: {
          terms: {
            orderBy: { validFrom: 'asc' },
            include: { paymentTerm: true },
          },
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
      this.adwaveLeads(first, next),
    ]);
    const salaries = new Map<
      string,
      MonthSources['salaries'][number]['terms'][number][]
    >();
    for (const term of salaryTerms) {
      // Оклад тимлида AdWave — только в расчёте 2.2 (шкала по числу проектов)
      if (adwaveLeads.has(term.employeeId)) continue;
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
    }
    return {
      month,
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
                ...monthTerm(row, month),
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

  /**
   * Тимлиды AdWave месяца: их оклад по шкале проектов начисляет расчёт 2.2, поэтому общая
   * окладная строка для них не создаётся (решение 19.12.2026, ТЗ 2.2 §1).
   */
  private async adwaveLeads(first: Date, next: Date) {
    const db = this.txHost.tx;
    const lead = await db.projectRole.findUnique({
      where: { code: 'TEAM_LEAD' },
      select: { id: true },
    });
    if (!lead) return new Set<string>();
    const terms = await db.adwaveEmployeeTerm.findMany({
      where: {
        projectRoleId: lead.id,
        direction: { adwavePay: true },
        validFrom: { lt: next },
        OR: [{ validTo: null }, { validTo: { gt: first } }],
      },
      select: { employeeId: true },
    });
    return new Set(terms.map((t) => t.employeeId));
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
