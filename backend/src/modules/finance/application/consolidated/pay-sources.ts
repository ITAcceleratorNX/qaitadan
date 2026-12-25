import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../../access/policy';
import {
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import {
  adwavePaySource,
  type PayLine,
  type PaySource,
  type ReportDirection,
} from '../../domain/consolidated-report';
import {
  isLocked,
  type StatementLine,
  type StatementStatus,
} from '../../domain/payroll-statement';
import { AdwaveAccrualReport } from '../adwave-accrual-report';
import {
  reportState,
  reportVersion,
  type ReportState,
} from '../adwave-report-meta';
import { StatementContents } from '../payroll-statement/statement-content';
import { PayrollMonthStateQuery } from '../production-payroll/payroll-month-state-query';

export interface PaySourceHead {
  readonly version: string;
  readonly state: ReportState;
  readonly updatedAt: string | null;
  readonly runVersion: number | null;
  readonly statement: {
    readonly id: string;
    readonly status: StatementStatus;
    readonly revision: number;
  } | null;
}
export interface LoadedPay {
  readonly head: PaySourceHead;
  readonly source: PaySource;
  /** Имена источника: у AdWave они записаны в версию ведомости */
  readonly names: ReadonlyMap<string, string>;
}

/** Часть ведомости Production: у сохранённой версии и у черновика расчёта она одинакова. */
type StoredLine = Omit<StatementLine, 'details'> & {
  readonly details: unknown;
};

/**
 * Начисления месяца по направлениям (ТЗ 4.1 §5): из версии ведомости, а пока её нет — из
 * действующего расчёта. Суммы не пересчитываются.
 */
@Injectable()
export class PaySources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly adwave: AdwaveAccrualReport,
    private readonly contents: StatementContents,
    private readonly months: PayrollMonthStateQuery,
  ) {}

  load(
    access: AccessContext,
    direction: ReportDirection,
    month: BusinessDate,
  ): Promise<LoadedPay> {
    return direction.kind === 'ADWAVE'
      ? this.fromAdwave(access, direction, month)
      : this.fromProduction(access, direction, month);
  }

  private async fromAdwave(
    access: AccessContext,
    direction: ReportDirection,
    month: BusinessDate,
  ): Promise<LoadedPay> {
    const { head, source, snapshot } = await this.adwave.collect(access, {
      directionId: direction.id,
      month,
    });
    const ids = source.employees.map((e) => e.employeeId);
    return {
      head: {
        version: head.version,
        state: head.state,
        updatedAt: head.updatedAt,
        runVersion: head.runVersion,
        statement: head.statement,
      },
      source: adwavePaySource(source, direction, {
        calculated: snapshot !== null,
        partners: await this.partners(ids),
      }),
      names: new Map(
        source.employees.map((e) => [e.employeeId, e.employeeName]),
      ),
    };
  }

  private async fromProduction(
    access: AccessContext,
    direction: ReportDirection,
    month: BusinessDate,
  ): Promise<LoadedPay> {
    const db = this.txHost.tx;
    const [state, statement, content] = await Promise.all([
      this.months.view(access, direction.id, month),
      db.payrollStatement.findUnique({
        where: {
          directionId_month: {
            directionId: direction.id,
            month: businessDateToUtc(month),
          },
        },
        select: { id: true, status: true, revision: true },
      }),
      this.contents.build(direction.id, month),
    ]);
    const version =
      statement &&
      (await db.payrollStatementVersion.findUniqueOrThrow({
        where: {
          statementId_revision: {
            statementId: statement.id,
            revision: statement.revision,
          },
        },
        select: { contentHash: true },
      }));
    const locked = statement !== null && isLocked(statement.status);
    const stored: readonly StoredLine[] = statement
      ? await this.stored(statement.id, statement.revision)
      : (content?.lines ?? []);
    // Черновик собран не из действующего расчёта: сначала его нужно обновить
    const behind = version && !locked && version.contentHash !== content?.hash;
    const lines = await this.lines(direction, month, stored);
    return {
      head: {
        version: reportVersion(access, {
          kind: 'PRODUCTION_ACCRUALS',
          directionId: direction.id,
          month,
          statement,
          hash: version?.contentHash ?? content?.hash ?? null,
          lines,
        }),
        state: behind ? 'OUTDATED' : reportState([state.state]),
        updatedAt: content?.run.refreshedAt.toISOString() ?? null,
        runVersion: content?.run.versionNo ?? null,
        statement,
      },
      source: {
        direction,
        calculated: content !== null || statement !== null,
        hasStatement: statement !== null,
        locked,
        lines,
        employeeIssues: new Map(),
      },
      names: new Map(),
    };
  }

  private async stored(
    statementId: string,
    revision: number,
  ): Promise<StoredLine[]> {
    const rows = await this.txHost.tx.payrollStatementLine.findMany({
      where: { statementId, revision },
      orderBy: { lineKey: 'asc' },
    });
    return rows.map(({ lineKey, workMonth, amount, ...row }) => ({
      ...row,
      key: lineKey,
      workMonth: utcToBusinessDate(workMonth),
      amount: amount?.toFixed(2) ?? null,
    }));
  }

  private async lines(
    direction: ReportDirection,
    month: BusinessDate,
    stored: readonly StoredLine[],
  ): Promise<PayLine[]> {
    // Условие не выполнено — начисления нет: это не пропуск и не нулевая сумма
    const rows = stored.filter((l) => l.state !== 'NOT_APPLICABLE');
    const db = this.txHost.tx;
    const ids = (pick: (l: StoredLine) => string | null) => [
      ...new Set(rows.flatMap((l) => pick(l) ?? [])),
    ];
    const [projects, assignments, periods, carryovers] = await Promise.all([
      db.project.findMany({
        where: { id: { in: ids((l) => l.projectId) } },
        select: { id: true, name: true },
      }),
      db.projectAssignment.findMany({
        where: { id: { in: ids((l) => l.assignmentId) } },
        select: { id: true, projectRole: { select: { name: true } } },
      }),
      db.projectPeriod.findMany({
        where: { id: { in: ids((l) => l.projectPeriodId) } },
        select: { id: true, startsOn: true },
      }),
      db.payrollCarryover.findMany({
        where: {
          lineKey: { in: ids((l) => l.key) },
          line: {
            statementVersion: { statement: { directionId: direction.id } },
          },
        },
        select: {
          lineKey: true,
          sourceMonth: true,
          statementId: true,
          amount: true,
        },
      }),
    ]);
    const projectNames = new Map(projects.map((p) => [p.id, p.name]));
    const roleNames = new Map(
      assignments.map((a) => [a.id, a.projectRole.name]),
    );
    const starts = new Map(
      periods.map((p) => [p.id, utcToBusinessDate(p.startsOn)]),
    );
    const carried = new Map(carryovers.map((c) => [c.lineKey, c]));
    const carryOf = (l: StoredLine): PayLine['carry'] => {
      if (l.section !== 'INCOMING' && l.section !== 'FUTURE') return null;
      const record = carried.get(l.key);
      const start = starts.get(l.projectPeriodId ?? '');
      return {
        sourceMonth:
          l.section === 'FUTURE'
            ? month
            : record
              ? utcToBusinessDate(record.sourceMonth)
              : start
                ? firstDayOfMonth(start)
                : month,
        targetMonth: l.workMonth,
        statementId: record?.statementId ?? null,
        state: !record
          ? 'SOURCE_NOT_CLOSED'
          : l.amount !== null && record.amount.equals(l.amount)
            ? 'CONFIRMED'
            : 'AMOUNT_DIFFERS',
      };
    };
    return rows.map((l) => ({
      key: l.key,
      directionId: direction.id,
      employeeId: l.employeeId,
      recipientType: l.isPartner ? 'PARTNER' : 'EMPLOYEE',
      section: l.section,
      component:
        l.kind === 'SALARY'
          ? 'SALARY'
          : l.kind === 'ADJUSTMENT'
            ? 'ADJUSTMENT'
            : 'VARIABLE',
      kind: l.kind,
      projectId: l.projectId,
      projectName: projectNames.get(l.projectId ?? '') ?? null,
      projectPeriodId: l.projectPeriodId,
      assignmentId: l.assignmentId,
      roleName: roleNames.get(l.assignmentId ?? '') ?? null,
      workMonth: l.workMonth,
      // Ожидаемое событие ещё не наступило: начислять нечего, данных хватает
      amount: l.state === 'AWAITING_EVENT' ? (l.amount ?? '0') : l.amount,
      issues: l.state === 'NEEDS_CLARIFICATION' ? l.gaps : [],
      salaryDirectionId: l.salaryDirectionId,
      paymentTermId: l.paymentTermId,
      accrualId: l.accrualId,
      carry: carryOf(l),
    }));
  }

  /** Внешние исполнители: то же правило, что в реестре Production. */
  private async partners(ids: readonly string[]) {
    const rows = await this.txHost.tx.employee.findMany({
      where: { id: { in: [...ids] }, category: 'FREELANCER' },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }
}
