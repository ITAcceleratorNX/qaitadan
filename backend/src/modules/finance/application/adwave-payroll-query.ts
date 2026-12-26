import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import {
  addMonths,
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { periodCosts } from '../domain/adwave-economics';
import { toTenge } from '../domain/adwave-payroll';
import { AdwaveEconomicsSources } from './adwave-economics-source';
import { AdwavePayrollService, presentIssue } from './adwave-payroll.service';

export interface PayrollFilter {
  readonly employeeId?: string;
  readonly projectRoleId?: string;
  readonly projectId?: string;
  /** true — только строки с пропусками */
  readonly incomplete?: boolean;
}

const day = utcToBusinessDate;
const exact = (v: { toString(): string } | null) =>
  v == null ? null : v.toString();

/**
 * Свод и детализация запуска (ТЗ 2.2 §7–8). Фильтры меняют отображение, а не состав
 * расчёта. Сотрудник с областью «свои» видит только свою строку; чужая — как несуществующая.
 */
@Injectable()
export class AdwavePayrollQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly payroll: AdwavePayrollService,
    private readonly economics: AdwaveEconomicsSources,
  ) {}

  /**
   * Область строк запуска: у запуска одно направление, поэтому достаточно проверить его.
   * «Все» — без ограничения, «свои» — только строка самого сотрудника.
   */
  private scoped(
    access: AccessContext,
    directionId: string,
  ): { employeeId?: string } {
    if (access.allows(P.ACCRUAL_BASIS_READ, directionId, {})) return {};
    if (
      access.employeeId &&
      access.allows(P.ACCRUAL_BASIS_READ, directionId, { SELF: true })
    )
      return { employeeId: access.employeeId };
    throw new DomainError('NOT_FOUND');
  }

  /** Действующий черновик месяца и история запусков. */
  async month(
    access: AccessContext,
    month: BusinessDate,
    directionId?: string,
  ) {
    const id = await this.payroll.direction(
      access,
      P.ACCRUAL_BASIS_READ,
      directionId,
    );
    const runs = await this.txHost.tx.adwavePayrollRun.findMany({
      where: {
        directionId: id,
        month: businessDateToUtc(firstDayOfMonth(month)),
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true },
    });
    const history = await Promise.all(
      runs.map((r) => this.payroll.present(r.id)),
    );
    return {
      current: history.find((r) => r.status !== 'SUPERSEDED') ?? null,
      history,
      uncovered: await this.uncovered(id, firstDayOfMonth(month)),
    };
  }

  /**
   * Участники проектов месяца, которым расчёт ничего не начисляет: роли нет в 2.2, а
   * сдельных условий и поправки по проекту нет. Правило то же, что в экономике проекта.
   */
  private async uncovered(directionId: string, month: BusinessDate) {
    const rows = await this.txHost.tx.projectPeriod.findMany({
      where: {
        project: { directionId },
        startsOn: { lt: businessDateToUtc(addMonths(month, 1)) },
        endsOn: { gte: businessDateToUtc(month) },
      },
      select: { id: true, projectId: true, startsOn: true, endsOn: true },
      orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
    });
    const periods = rows.map((r) => ({
      ...r,
      directionId,
      startsOn: day(r.startsOn),
      endsOn: day(r.endsOn),
    }));
    const sources = await this.economics.load(periods);
    const issues = periods.flatMap((period) => {
      const source = sources.get(period.id);
      if (!source) return [];
      return periodCosts(period, source.data)
        .problems.filter((p) => p.code === 'ROLE_NOT_CALCULATED')
        .map(({ code, employeeId, assignmentId }) =>
          presentIssue({
            code,
            employeeId,
            assignmentId,
            periodId: period.id,
            projectId: period.projectId,
          }),
        );
    });
    return this.payroll.named(issues);
  }

  async employees(
    access: AccessContext,
    runId: string,
    filter: PayrollFilter,
    page: PageRequest,
  ) {
    const run = await this.run(access, runId);
    const where = {
      AND: [
        this.scoped(access, run.directionId),
        { runId },
        filter.employeeId ? { employeeId: filter.employeeId } : {},
        filter.incomplete ? { complete: false } : {},
        filter.projectRoleId || filter.projectId
          ? {
              employee: {
                adwavePayrollItems: {
                  some: {
                    runId,
                    projectId: filter.projectId,
                    projectRoleId: filter.projectRoleId,
                  },
                },
              },
            }
          : {},
      ],
    };
    const db = this.txHost.tx;
    const [total, rows] = await Promise.all([
      db.adwavePayrollEmployee.count({ where }),
      db.adwavePayrollEmployee.findMany({
        where,
        include: { employee: { select: { fullName: true } } },
        orderBy: [{ employee: { fullName: 'asc' } }, { employeeId: 'asc' }],
        ...pageWindow(page),
      }),
    ]);
    return toPage(
      rows.map((r) => ({
        employeeId: r.employeeId,
        employeeName: r.employee.fullName,
        newParts: toTenge(r.newParts.toString()),
        incoming: toTenge(r.incoming.toString()),
        salary: toTenge(r.salary.toString()),
        penalties: toTenge(r.penalties.toString()),
        adjustments: toTenge(r.adjustments.toString()),
        monthTotal: toTenge(r.monthTotal.toString()),
        preliminary: toTenge(r.preliminary.toString()),
        complete: r.complete,
        issueCount: (r.issues as unknown[]).length,
      })),
      total,
      page,
    );
  }

  /** Расшифровка сотрудника: компоненты, формулы, части по месяцам, оклад и поправки. */
  async employee(access: AccessContext, runId: string, employeeId: string) {
    const run = await this.run(access, runId);
    const db = this.txHost.tx;
    const line = await db.adwavePayrollEmployee.findFirst({
      where: {
        AND: [this.scoped(access, run.directionId), { runId, employeeId }],
      },
      include: { employee: { select: { fullName: true } } },
    });
    if (!line) throw new DomainError('NOT_FOUND');
    const [items, parts, adjustments] = await Promise.all([
      db.adwavePayrollItem.findMany({
        where: { runId, employeeId },
        include: {
          role: { select: { code: true, name: true } },
          period: {
            select: {
              startsOn: true,
              endsOn: true,
              project: { select: { name: true } },
            },
          },
        },
        orderBy: [{ periodId: 'asc' }, { assignmentId: 'asc' }],
      }),
      db.adwavePayrollPart.findMany({
        where: { runId, employeeId },
        orderBy: [{ month: 'asc' }, { fromDay: 'asc' }],
      }),
      db.adwavePayAdjustment.findMany({
        where: { id: { in: line.adjustmentIds } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      employeeId,
      employeeName: line.employee.fullName,
      complete: line.complete,
      totals: {
        newParts: exact(line.newParts),
        incoming: exact(line.incoming),
        openingBalance: exact(line.openingBalance),
        salary: exact(line.salary),
        penalties: exact(line.penalties),
        adjustments: exact(line.adjustments),
        monthTotal: exact(line.monthTotal),
        preliminary: exact(line.preliminary),
        monthTotalRounded: toTenge(line.monthTotal.toString()),
        preliminaryRounded: toTenge(line.preliminary.toString()),
      },
      salary: line.salaryDetail,
      future: line.future,
      issues: (
        line.issues as unknown as Parameters<typeof presentIssue>[0][]
      ).map(presentIssue),
      items: items.map((i) => ({
        periodId: i.periodId,
        assignmentId: i.assignmentId,
        projectId: i.projectId,
        projectName: i.period.project.name,
        periodStartsOn: day(i.period.startsOn),
        periodEndsOn: day(i.period.endsOn),
        roleCode: i.role.code,
        roleName: i.role.name,
        fullAmount: exact(i.fullAmount),
        complete: i.complete,
        zeroReason: i.zeroReason,
        components: i.components,
        issues: (
          i.issues as unknown as Parameters<typeof presentIssue>[0][]
        ).map(presentIssue),
        inputs: i.inputs,
        parts: parts
          .filter(
            (p) =>
              p.periodId === i.periodId && p.assignmentId === i.assignmentId,
          )
          .map((p) => ({
            month: day(p.month),
            from: day(p.fromDay),
            to: day(p.toDay),
            days: p.days,
            periodDays: p.periodDays,
            sharePercent: p.sharePercent.toString(),
            amount: p.amount.toString(),
            rounded: toTenge(p.amount.toString()),
          })),
      })),
      adjustments: adjustments.map((a) => ({
        id: a.id,
        kind: a.kind,
        amount: a.amount.toFixed(2),
        targetMonth: day(a.targetMonth),
        reason: a.reason,
        projectId: a.projectId,
        transferId: a.transferId,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  /** Запуск в направлении, доступном для чтения; иначе — как несуществующий. */
  private async run(access: AccessContext, runId: string) {
    const run = await this.txHost.tx.adwavePayrollRun.findUnique({
      where: { id: runId },
      select: { directionId: true },
    });
    if (
      !run ||
      !access.allows(P.ACCRUAL_BASIS_READ, run.directionId, { SELF: true })
    )
      throw new DomainError('NOT_FOUND');
    return run;
  }
}
