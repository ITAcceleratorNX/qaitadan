import { Injectable } from '@nestjs/common';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import { MoneyDecimal } from '../../../platform/money/money';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import {
  periodCosts,
  type CostLine,
  type PeriodCosts,
} from '../domain/adwave-economics';
import {
  AdwaveEconomicsSources,
  type AdwaveCostSource,
} from './adwave-economics-source';

export interface BreakdownFilter extends PageRequest {
  /** Показатель: части начислений, доли окладов или поправки проекта */
  readonly kind?: CostLine['kind'];
  readonly employeeId?: string;
  /** Версия расчёта; недействующая — конфликт с номером действующей */
  readonly runId?: string;
}

const day = utcToBusinessDate;
const ITEM_SELECT = {
  runId: true,
  periodId: true,
  assignmentId: true,
  fullAmount: true,
  components: true,
  inputs: true,
  role: { select: { id: true, code: true, name: true } },
  parts: {
    select: {
      month: true,
      fromDay: true,
      toDay: true,
      days: true,
      periodDays: true,
      sharePercent: true,
    },
  },
} as const;

/** Одна и та же строка в действующем и прежнем расчётах. */
const lineKey = (l: CostLine) =>
  [l.kind, l.month, l.employeeId, l.assignmentId, l.adjustmentId].join('/');

/**
 * Расшифровка ФОТ периода AdWave (ТЗ 2.6 §6–7): сотрудник, роль, месяц, дни, доля,
 * источник ставки, сумма до и после изменения и ссылка на основание. Полный доступ к
 * основаниям — весь период; доступ «свои» — только собственные строки и их сумма.
 */
@Injectable()
export class AdwaveEconomicsBreakdown {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly sources: AdwaveEconomicsSources,
  ) {}

  @Transactional()
  async get(access: AccessContext, periodId: string, filter: BreakdownFilter) {
    const period = await this.period(periodId);
    const { directionId } = period;
    const full = access.allows(P.ACCRUAL_BASIS_READ, directionId, {});
    const own = access.employeeId;
    if (
      !full &&
      !(own && access.allows(P.ACCRUAL_BASIS_READ, directionId, { SELF: true }))
    )
      throw new DomainError('NOT_FOUND');
    const [active, previous] = await Promise.all([
      this.sources.load([period]),
      this.sources.load([period], 'PREVIOUS'),
    ]);
    const source = active.get(periodId);
    const old = previous.get(periodId);
    if (!source || !old) throw new DomainError('NOT_FOUND');
    const costs = periodCosts(period, source.data);
    const visible = (l: { employeeId: string }) => full || l.employeeId === own;
    // Нет ни одной своей строки — период для сотрудника как несуществующий
    if (!full && !costs.lines.some(visible)) throw new DomainError('NOT_FOUND');
    if (filter.runId && !costs.runIds.includes(filter.runId))
      throw new DomainError('ADWAVE_PAYROLL_CONFLICT', {
        currentVersion: Math.max(
          0,
          ...costs.runIds.map((id) => source.runs.get(id)?.version ?? 0),
        ),
      });
    const lines = compare(costs, periodCosts(period, old.data), old)
      .filter(visible)
      .filter(
        (l) =>
          (!filter.kind || l.kind === filter.kind) &&
          (!filter.employeeId || l.employeeId === filter.employeeId) &&
          (!filter.runId || l.runId === filter.runId),
      );
    const { skip, take } = pageWindow(filter);
    const rows = await this.present(
      periodId,
      lines.slice(skip, skip + take),
      source,
    );
    const sum = (values: readonly (string | null)[]) =>
      values.reduce((s, v) => s.plus(v ?? 0), new MoneyDecimal(0)).toFixed(2);
    return {
      projectPeriodId: periodId,
      projectId: period.projectId,
      // Итоги всей выборки, а не страницы
      total: sum(lines.map((l) => l.amount)),
      totalDelta: sum(lines.map((l) => l.delta)),
      complete:
        costs.problems.filter((p) =>
          p.employeeId ? visible({ employeeId: p.employeeId }) : true,
        ).length === 0,
      ...toPage(rows, lines.length, filter),
    };
  }

  private async period(id: string) {
    const row = await this.txHost.tx.projectPeriod.findFirst({
      where: { id, project: { direction: { adwavePay: true } } },
      select: {
        id: true,
        projectId: true,
        startsOn: true,
        endsOn: true,
        project: { select: { directionId: true } },
      },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return {
      id: row.id,
      projectId: row.projectId,
      directionId: row.project.directionId,
      startsOn: day(row.startsOn),
      endsOn: day(row.endsOn),
    };
  }

  /** Подробности только для строк страницы. */
  private async present(
    periodId: string,
    lines: readonly ComparedLine[],
    source: AdwaveCostSource,
  ) {
    const db = this.txHost.tx;
    const adjustmentIds = lines.flatMap((l) => l.adjustmentId ?? []);
    const [items, carryovers, adjustments, employees] = await Promise.all([
      db.adwavePayrollItem.findMany({
        where: {
          periodId,
          runId: { in: [...new Set(lines.flatMap((l) => l.runId ?? []))] },
          assignmentId: { in: lines.flatMap((l) => l.assignmentId ?? []) },
        },
        select: ITEM_SELECT,
      }),
      db.adwavePayrollCarryover.findMany({
        where: {
          periodId,
          assignmentId: { in: lines.flatMap((l) => l.assignmentId ?? []) },
        },
        include: { role: { select: { id: true, code: true, name: true } } },
      }),
      db.adwavePayAdjustment.findMany({
        where: { id: { in: adjustmentIds } },
        include: { role: { select: { id: true, code: true, name: true } } },
      }),
      db.employee.findMany({
        where: { id: { in: [...new Set(lines.map((l) => l.employeeId))] } },
        select: { id: true, fullName: true },
      }),
    ]);
    const names = new Map(employees.map((e) => [e.id, e.fullName]));
    return lines.map((l) => {
      const item = items.find(
        (i) => i.runId === l.runId && i.assignmentId === l.assignmentId,
      );
      const part = item?.parts.find((p) => day(p.month) === l.month);
      const carried = carryovers.find(
        (c) =>
          c.assignmentId === l.assignmentId && day(c.targetMonth) === l.month,
      );
      const adjustment = adjustments.find((a) => a.id === l.adjustmentId);
      const range = part ?? carried;
      const role = item?.role ?? carried?.role ?? adjustment?.role ?? null;
      const run = l.runId ? source.runs.get(l.runId) : undefined;
      const inputs = item?.inputs as { rateGrade?: string | null } | undefined;
      return {
        kind: l.kind,
        change: l.change,
        employeeId: l.employeeId,
        employeeName: names.get(l.employeeId) ?? '',
        roleCode: role?.code ?? null,
        roleName: role?.name ?? null,
        assignmentId: l.assignmentId ?? null,
        month: l.month,
        from: range ? day(range.fromDay) : null,
        to: range ? day(range.toDay) : null,
        days: range?.days ?? null,
        periodDays: range?.periodDays ?? null,
        sharePercent: range?.sharePercent.toString() ?? null,
        rateGrade: inputs?.rateGrade ?? null,
        fullAmount:
          (item?.fullAmount ?? carried?.fullAmount)?.toFixed(2) ?? null,
        components: components(item?.components),
        salary: l.salary
          ? {
              amount: new MoneyDecimal(l.salary.amount).toFixed(2),
              plannedProjects: l.salary.plannedProjects,
              projectCount: l.salary.projectCount,
            }
          : null,
        adjustment: adjustment
          ? {
              id: adjustment.id,
              kind: adjustment.kind,
              reason: adjustment.reason,
              sourceStatementId: adjustment.sourceStatementId,
            }
          : null,
        // Перенос: исходная часть — в ведомости месяца, где период начался
        carriedFrom: carried
          ? {
              statementId: carried.statementId,
              month: day(carried.sourceMonth),
            }
          : null,
        confirmed: l.confirmed,
        runId: l.runId,
        runVersion: run?.version ?? null,
        statementId: run?.statementId ?? null,
        before: l.before,
        amount: new MoneyDecimal(l.amount).toFixed(2),
        delta: l.delta,
      };
    });
  }
}

type ComparedLine = CostLine & {
  readonly change: 'ADDED' | 'REMOVED' | 'CHANGED' | 'SAME';
  /** null — прежнего расчёта месяца нет */
  readonly before: string | null;
  readonly delta: string | null;
};

/** Действующие строки рядом с прежними; исключённая строка остаётся с суммой 0. */
function compare(
  now: PeriodCosts,
  was: PeriodCosts,
  old: AdwaveCostSource,
): ComparedLine[] {
  const before = new Map(was.lines.map((l) => [lineKey(l), l]));
  const known = new Set([...old.runs.values()].map((r) => r.month));
  const fixed = (value: string) => new MoneyDecimal(value).toFixed(2);
  const rows = now.lines.map((l): ComparedLine => {
    const previous = before.get(lineKey(l));
    before.delete(lineKey(l));
    if (!previous && !known.has(l.month))
      return { ...l, change: 'SAME', before: null, delta: null };
    const delta = fixed(
      new MoneyDecimal(l.amount).minus(previous?.amount ?? 0).toString(),
    );
    return {
      ...l,
      change: !previous
        ? 'ADDED'
        : new MoneyDecimal(delta).isZero()
          ? 'SAME'
          : 'CHANGED',
      before: fixed(previous?.amount ?? '0'),
      delta,
    };
  });
  const removed = [...before.values()].map((l): ComparedLine => ({
    ...l,
    amount: '0',
    confirmed: false,
    change: 'REMOVED',
    before: fixed(l.amount),
    delta: fixed(new MoneyDecimal(l.amount).neg().toString()),
  }));
  return [...rows, ...removed].sort(
    (a, b) =>
      a.month.localeCompare(b.month) ||
      a.employeeId.localeCompare(b.employeeId) ||
      lineKey(a).localeCompare(lineKey(b)),
  );
}

function components(value: unknown) {
  if (!Array.isArray(value)) return [];
  return (
    value as {
      code: string;
      amount: string | null;
      zeroReason?: string;
      base?: string | null;
      coefficient?: string;
      details?: Record<string, unknown>;
    }[]
  ).map((c) => ({
    code: c.code,
    amount: c.amount === null ? null : new MoneyDecimal(c.amount).toFixed(2),
    base: c.base ?? null,
    coefficient: c.coefficient ?? null,
    zeroReason: c.zeroReason ?? null,
  }));
}
