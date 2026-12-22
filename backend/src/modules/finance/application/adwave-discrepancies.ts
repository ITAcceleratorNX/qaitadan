import { Injectable } from '@nestjs/common';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import { toTenge, type MonthRun } from '../domain/adwave-payroll';
import {
  isLocked,
  monthDiscrepancies,
  type MonthResult,
} from '../domain/adwave-statement';
import { AdwavePayrollChanges } from './adwave-payroll-changes';

const day = utcToBusinessDate;

/**
 * Расхождение утверждённой или закрытой ведомости с текущими данными (ТЗ 2.5 §3).
 * Считается при чтении той же функцией 2.2 на дату исходного расчёта: ведомость, переносы
 * и выгрузка не меняются. Поправку в открытом месяце создаёт пользователь с правом.
 */
@Injectable()
export class AdwaveDiscrepancies {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly changes: AdwavePayrollChanges,
  ) {}

  @Transactional()
  async get(access: AccessContext, statementId: string) {
    const db = this.txHost.tx;
    const statement = await db.adwavePayrollStatement.findUnique({
      where: { id: statementId },
      include: {
        run: { select: { id: true, calculatedOn: true, rules: true } },
      },
    });
    if (!statement) throw new DomainError('NOT_FOUND');
    const { directionId } = statement;
    const full = access.allows(P.ACCRUAL_BASIS_READ, directionId, {});
    if (
      !full &&
      !(
        access.employeeId &&
        access.allows(P.ACCRUAL_BASIS_READ, directionId, { SELF: true })
      )
    )
      throw new DomainError('NOT_FOUND');
    const month = day(statement.month);
    const canAdjust = access.allows(P.ACCRUAL_ADJUST, directionId, {});
    const empty = {
      statementId,
      month,
      protected: isLocked(statement.status),
      unresolved: 0,
      canAdjust,
      rows: [],
    };
    if (!empty.protected) return empty;
    const { run } = await this.changes.evaluate(
      directionId,
      month,
      statement.run,
      day(statement.run.calculatedOn),
    );
    const visible = (id?: string) => full || id === access.employeeId;
    // Новые данные неполны: разницу по этим строкам назвать нельзя
    const open = run?.issues.filter((i) => visible(i.employeeId)) ?? [];
    if (!run) return { ...empty, unresolved: 1 };
    const skip = new Set(run.issues.flatMap((i) => i.assignmentId ?? []));
    const [stored, compensated] = await Promise.all([
      this.stored(statement.run.id),
      this.compensated(statementId),
    ]);
    const priced = (r: MonthResult): MonthResult => ({
      parts: r.parts.filter((p) => !skip.has(p.assignmentId)),
      salaries: r.salaries,
    });
    const rows = monthDiscrepancies({
      month,
      closed: statement.status === 'CLOSED',
      stored: priced(stored),
      current: priced(resultOf(run)),
      compensated,
    }).filter((r) => visible(r.employeeId));
    return {
      ...empty,
      unresolved: open.length,
      rows: await this.named(rows),
    };
  }

  private async stored(runId: string): Promise<MonthResult> {
    const db = this.txHost.tx;
    const [parts, employees] = await Promise.all([
      db.adwavePayrollPart.findMany({
        where: { runId },
        include: {
          item: {
            select: {
              projectId: true,
              projectRoleId: true,
              period: { select: { startsOn: true } },
            },
          },
        },
      }),
      db.adwavePayrollEmployee.findMany({
        where: { runId },
        select: { employeeId: true, salary: true },
      }),
    ]);
    return {
      parts: parts.map((p) => ({
        periodId: p.periodId,
        projectId: p.item.projectId,
        assignmentId: p.assignmentId,
        employeeId: p.employeeId,
        projectRoleId: p.item.projectRoleId,
        periodStartsOn: day(p.item.period.startsOn),
        month: day(p.month),
        amount: p.amount.toString(),
      })),
      salaries: new Map(
        employees.map((e) => [e.employeeId, e.salary.toString()]),
      ),
    };
  }

  /** Поправки со ссылкой на ведомость: разница, которую уже учли в открытых месяцах. */
  private async compensated(statementId: string) {
    const rows = await this.txHost.tx.adwavePayAdjustment.findMany({
      where: { sourceStatementId: statementId },
      select: { employeeId: true, kind: true, amount: true },
    });
    const sums = new Map<string, string>();
    for (const r of rows)
      sums.set(
        r.employeeId,
        new MoneyDecimal(sums.get(r.employeeId) ?? 0)
          .plus(
            r.kind === 'PENALTY'
              ? r.amount.neg().toString()
              : r.amount.toString(),
          )
          .toString(),
      );
    return sums;
  }

  private async named(rows: ReturnType<typeof monthDiscrepancies>) {
    const db = this.txHost.tx;
    const lines = rows.flatMap((r) => r.lines);
    const [employees, projects, roles] = await Promise.all([
      db.employee.findMany({
        where: { id: { in: rows.map((r) => r.employeeId) } },
        select: { id: true, fullName: true },
      }),
      db.project.findMany({
        where: { id: { in: lines.flatMap((l) => l.projectId ?? []) } },
        select: { id: true, name: true },
      }),
      db.projectRole.findMany({
        where: { id: { in: lines.flatMap((l) => l.projectRoleId ?? []) } },
        select: { id: true, name: true },
      }),
    ]);
    return rows
      .map((r) => ({
        employeeId: r.employeeId,
        employeeName:
          employees.find((e) => e.id === r.employeeId)?.fullName ?? '',
        delta: toTenge(r.delta),
        compensated: toTenge(r.compensated),
        remaining: toTenge(r.remaining),
        lines: r.lines.map((l) => ({
          kind: l.kind,
          projectId: l.projectId,
          projectName: projects.find((p) => p.id === l.projectId)?.name ?? null,
          periodId: l.periodId,
          roleName: roles.find((x) => x.id === l.projectRoleId)?.name ?? null,
          month: l.month,
          before: toTenge(l.before),
          after: toTenge(l.after),
          delta: toTenge(l.delta),
        })),
      }))
      .sort((a, b) => a.employeeName.localeCompare(b.employeeName, 'ru'));
  }
}

function resultOf(run: MonthRun): MonthResult {
  const items = new Map(
    run.items.map((i) => [`${i.periodId}/${i.assignmentId}`, i]),
  );
  return {
    parts: run.parts.flatMap((p) => {
      const item = items.get(`${p.periodId}/${p.assignmentId}`);
      // Закреплённый перенос без строки расчёта в сохранённых частях тоже отсутствует
      return item ? [{ ...p, projectRoleId: item.projectRoleId }] : [];
    }),
    salaries: new Map(
      run.employees.map((e) => [e.employeeId, e.salary?.amount ?? '0']),
    ),
  };
}
