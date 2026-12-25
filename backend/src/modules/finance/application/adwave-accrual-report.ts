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
import {
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import { toTenge } from '../domain/adwave-payroll';
import {
  accrualRows,
  carryLines,
  onlyProject,
  sortAccruals,
  type AccrualsFilter,
  type AccrualsSource,
  type AccrualSort,
} from '../domain/adwave-report';
import type { StatementSnapshot } from '../domain/adwave-statement';
import { AdwavePayrollRefreshQuery } from './adwave-payroll-refresh-query';
import { AdwavePayrollService } from './adwave-payroll.service';
import { presentRow } from './adwave-statement-query';
import { AdwaveStatementSnapshots } from './adwave-statement-snapshots';
import { AdwaveStatementService } from './adwave-statement.service';
import {
  assertExportable,
  assertReport,
  assertVersion,
  canExport,
  reportState,
  reportVersion,
  type ReportState,
} from './adwave-report-meta';

export interface AccrualReportQuery extends AccrualsFilter {
  readonly directionId?: string;
  /** Любой день расчётного месяца; по умолчанию — текущий */
  readonly month?: BusinessDate;
}
export interface AccrualReportOrder {
  readonly sort: AccrualSort;
  readonly order: 'asc' | 'desc';
}

const day = utcToBusinessDate;
const SNAPSHOT = { isolationLevel: 'RepeatableRead' } as const;

/**
 * Отчёт AdWave «Начисления» (ТЗ 2.7 §4): суммы сотрудников из ведомости месяца, а пока её
 * нет — из действующего расчёта 2.2. Ничего не пересчитывает и не создаёт. Доступ «свои»
 * — только собственная строка, и итоги считаются по ней же.
 */
@Injectable()
export class AdwaveAccrualReport {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly payroll: AdwavePayrollService,
    private readonly statements: AdwaveStatementService,
    private readonly snapshots: AdwaveStatementSnapshots,
    private readonly refresh: AdwavePayrollRefreshQuery,
    private readonly calendar: BusinessCalendar,
  ) {}

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async summary(access: AccessContext, query: AccrualReportQuery) {
    return (await this.collect(access, query)).head;
  }

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async rows(
    access: AccessContext,
    query: AccrualReportQuery & AccrualReportOrder & { version: string },
    page: PageRequest,
  ) {
    const { head, rows } = await this.collect(access, query);
    assertVersion(query.version, head.version);
    const { skip, take } = pageWindow(page);
    return toPage(
      sortAccruals(rows, query.sort, query.order).slice(skip, skip + take),
      rows.length,
      page,
    );
  }

  /** Сотрудник: проекты, роли, компоненты, поправки и остатки с их источником. */
  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async employee(
    access: AccessContext,
    query: AccrualReportQuery & { version: string },
    employeeId: string,
  ) {
    const { head, rows, source, snapshot } = await this.collect(access, query);
    assertVersion(query.version, head.version);
    const row = rows.find((r) => r.employeeId === employeeId);
    const full = source.employees.find((e) => e.employeeId === employeeId);
    if (!row || !full || !snapshot) throw new DomainError('NOT_FOUND');
    const own = onlyProject(full, query.projectId);
    const { roles, adjustmentRows } = presentRow(own, head.month);
    return {
      ...row,
      runId: snapshot.run.id,
      openingBalance:
        query.projectId || full.openingBalance === null
          ? null
          : toTenge(full.openingBalance),
      roles,
      adjustmentRows,
      ...this.carry(source, own),
    };
  }

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async exportData(
    access: AccessContext,
    query: AccrualReportQuery & AccrualReportOrder & { version: string },
  ) {
    const { head, rows, source } = await this.collect(access, query, true);
    assertVersion(query.version, head.version);
    assertExportable(head.state);
    const sorted = sortAccruals(rows, query.sort, query.order);
    return {
      head,
      rows: sorted,
      details: sorted.flatMap((row) => {
        const full = source.employees.find(
          (e) => e.employeeId === row.employeeId,
        );
        if (!full) return [];
        const employee = onlyProject(full, query.projectId);
        return [{ employee, ...this.carry(source, employee) }];
      }),
    };
  }

  private carry(
    source: AccrualsSource,
    employee: Parameters<typeof carryLines>[1],
  ) {
    const { incoming, future } = carryLines(source, employee);
    return { incomingLines: incoming, futureLines: future };
  }

  /** Начисления месяца целиком: их же читает сводный отчёт двух направлений (ТЗ 4.1). */
  async collect(
    access: AccessContext,
    query: AccrualReportQuery,
    exporting = false,
  ) {
    const directionId = await this.payroll.readable(access, query.directionId);
    assertReport(access, directionId, exporting);
    const month = firstDayOfMonth(query.month ?? this.calendar.today());
    const db = this.txHost.tx;
    const [statements, run, status] = await Promise.all([
      db.adwavePayrollStatement.findMany({
        where: { directionId, month: { lte: businessDateToUtc(month) } },
        select: {
          id: true,
          month: true,
          status: true,
          revision: true,
          runId: true,
        },
      }),
      db.adwavePayrollRun.findFirst({
        where: {
          directionId,
          month: businessDateToUtc(month),
          status: { not: 'SUPERSEDED' },
        },
        select: { id: true, version: true },
      }),
      this.refresh.status(access, month, directionId),
    ]);
    const statement = statements.find((s) => day(s.month) === month) ?? null;
    const snapshot = statement
      ? await this.statements.content(statement.id, statement.revision)
      : run
        ? await this.snapshots.build(run.id)
        : null;
    const locked =
      statement !== null && ['APPROVED', 'CLOSED'].includes(statement.status);
    const employees = this.visible(access, directionId, snapshot);
    const source: AccrualsSource = {
      month,
      employees,
      locked,
      hasStatement: statement !== null,
      carried: await this.carried(directionId, month, employees),
      statements: new Map(
        statements.map((s) => [day(s.month), { id: s.id, status: s.status }]),
      ),
    };
    const filter: AccrualsFilter = {
      employeeId: query.employeeId,
      projectId: query.projectId,
      status: query.status,
    };
    const { rows, totals } = accrualRows(source, filter);
    // Месяц пересчитали вручную, а ведомость собрана из прежнего расчёта
    const behind = !locked && statement !== null && statement.runId !== run?.id;
    const state: ReportState = behind
      ? 'OUTDATED'
      : reportState([status.state]);
    const content = {
      kind: 'ACCRUALS',
      directionId,
      month,
      filter,
      state,
      statement,
      run,
      // Снимок целиком: правка любой видимой строки меняет версию
      employees,
      carried: source.carried,
      statements: [...source.statements],
    };
    const projects = new Map(
      employees.flatMap((e) =>
        e.items.map((i) => [i.projectId, i.projectName] as const),
      ),
    );
    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name, 'ru');
    return {
      rows,
      source,
      snapshot,
      head: {
        version: reportVersion(access, content),
        directionId,
        currency: 'KZT' as const,
        month,
        state,
        updatedAt: status.lastSuccessAt,
        canExport: canExport(access, directionId),
        available: employees.length,
        statement: statement && {
          id: statement.id,
          status: statement.status,
          revision: statement.revision,
        },
        runVersion: run?.version ?? null,
        ...totals,
        employeeOptions: employees
          .map((e) => ({ id: e.employeeId, name: e.employeeName }))
          .sort(byName),
        projects: [...projects]
          .map(([id, name]) => ({ id, name }))
          .sort(byName),
      },
    };
  }

  private visible(
    access: AccessContext,
    directionId: string,
    snapshot: StatementSnapshot | null,
  ) {
    const employees = snapshot?.employees ?? [];
    return access.allows(P.ACCRUAL_BASIS_READ, directionId, {})
      ? employees
      : employees.filter((e) => e.employeeId === access.employeeId);
  }

  /** Закреплённые переносы в этот месяц — только видимых сотрудников. */
  private async carried(
    directionId: string,
    month: BusinessDate,
    employees: readonly { employeeId: string }[],
  ) {
    const rows = await this.txHost.tx.adwavePayrollCarryover.findMany({
      where: {
        directionId,
        targetMonth: businessDateToUtc(month),
        employeeId: { in: employees.map((e) => e.employeeId) },
      },
      include: {
        project: { select: { name: true } },
        role: { select: { name: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((c) => ({
      periodId: c.periodId,
      assignmentId: c.assignmentId,
      employeeId: c.employeeId,
      projectId: c.projectId,
      projectName: c.project.name,
      roleName: c.role.name,
      sourceMonth: day(c.sourceMonth),
      statementId: c.statementId,
      amount: c.amount.toString(),
    }));
  }
}
