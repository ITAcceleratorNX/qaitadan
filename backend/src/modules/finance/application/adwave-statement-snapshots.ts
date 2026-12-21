import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  firstDayOfMonth,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import type {
  SnapshotEmployee,
  StatementSnapshot,
} from '../domain/adwave-statement';
import { presentIssue } from './adwave-payroll.service';

const day = utcToBusinessDate;
const text = (v: { toString(): string }) => v.toString();

interface StoredIssue {
  code: string;
  employeeId?: string;
  projectId?: string;
}
interface StoredComponent {
  code: string;
  amount: string | null;
  zeroReason?: string;
}
interface StoredInputs {
  rateGrade?: string | null;
  sharePercent?: string;
  validFrom?: string;
  lastDay?: string | null;
}

/**
 * Снимок версии ведомости из строк запуска 2.2 (ТЗ 2.3–2.4 §6). Суммы берутся как есть —
 * повторного расчёта в ведомости нет. Имена проектов, ролей и сотрудников записываются в
 * снимок, чтобы выгрузка версии не зависела от последующих правок справочников.
 */
@Injectable()
export class AdwaveStatementSnapshots {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async build(runId: string): Promise<StatementSnapshot> {
    const db = this.txHost.tx;
    const run = await db.adwavePayrollRun.findUniqueOrThrow({
      where: { id: runId },
      include: { direction: { select: { name: true } } },
    });
    const [lines, items, parts, carryovers] = await Promise.all([
      db.adwavePayrollEmployee.findMany({
        where: { runId },
        include: { employee: { select: { fullName: true } } },
        orderBy: [{ employee: { fullName: 'asc' } }, { employeeId: 'asc' }],
      }),
      db.adwavePayrollItem.findMany({
        where: { runId },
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
        where: { runId },
        orderBy: [{ month: 'asc' }, { fromDay: 'asc' }],
      }),
      db.adwavePayrollCarryover.findMany({
        where: { directionId: run.directionId, targetMonth: run.month },
        select: { periodId: true, assignmentId: true },
      }),
    ]);
    const adjustmentIds = lines.flatMap((l) => l.adjustmentIds);
    const adjustments = adjustmentIds.length
      ? await db.adwavePayAdjustment.findMany({
          where: { id: { in: adjustmentIds } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
      : [];
    const month = firstDayOfMonth(day(run.month));
    const carried = new Set(
      carryovers.map((c) => `${c.periodId}/${c.assignmentId}`),
    );
    const names = new Map(
      lines.map((l) => [l.employeeId, l.employee.fullName]),
    );
    const projects = new Map(
      items.map((i) => [i.projectId, i.period.project.name]),
    );
    const employees: SnapshotEmployee[] = lines.map((l) => {
      const salary = l.salaryDetail as { projectIds?: string[] } | null;
      return {
        employeeId: l.employeeId,
        employeeName: l.employee.fullName,
        newParts: text(l.newParts),
        incoming: text(l.incoming),
        openingBalance: l.openingBalance ? text(l.openingBalance) : null,
        salary: text(l.salary),
        salaryProjectCount: salary?.projectIds?.length ?? null,
        penalties: text(l.penalties),
        adjustments: text(l.adjustments),
        monthTotal: text(l.monthTotal),
        preliminary: text(l.preliminary),
        future: l.future as unknown as SnapshotEmployee['future'],
        complete: l.complete,
        issueCodes: (l.issues as unknown as StoredIssue[]).map((i) => i.code),
        items: items
          .filter((i) => i.employeeId === l.employeeId)
          .map((i) => {
            const inputs = i.inputs as StoredInputs;
            const key = `${i.periodId}/${i.assignmentId}`;
            return {
              periodId: i.periodId,
              assignmentId: i.assignmentId,
              projectId: i.projectId,
              projectName: i.period.project.name,
              projectRoleId: i.projectRoleId,
              roleCode: i.role.code,
              roleName: i.role.name,
              periodStartsOn: day(i.period.startsOn),
              periodEndsOn: day(i.period.endsOn),
              fullAmount: text(i.fullAmount),
              rateGrade: inputs.rateGrade ?? null,
              sharePercent: inputs.sharePercent ?? '100',
              validFrom: inputs.validFrom ?? day(i.period.startsOn),
              lastDay: inputs.lastDay ?? null,
              zeroReason: i.zeroReason,
              components: i.components as unknown as StoredComponent[],
              issueCodes: (i.issues as unknown as StoredIssue[]).map(
                (x) => x.code,
              ),
              parts: parts
                .filter(
                  (p) =>
                    p.periodId === i.periodId &&
                    p.assignmentId === i.assignmentId,
                )
                .map((p) => ({
                  month: day(p.month),
                  from: day(p.fromDay),
                  to: day(p.toDay),
                  days: p.days,
                  periodDays: p.periodDays,
                  sharePercent: text(p.sharePercent),
                  amount: text(p.amount),
                  ...(day(p.month) === month && carried.has(key)
                    ? { carried: true }
                    : {}),
                })),
            };
          }),
        adjustmentRows: adjustments
          .filter((a) => a.employeeId === l.employeeId)
          .map((a) => ({
            id: a.id,
            kind: a.kind,
            amount: a.amount.toFixed(2),
            reason: a.reason,
            targetMonth: day(a.targetMonth),
            projectId: a.projectId,
            sourceStatementId: a.sourceStatementId,
          })),
      };
    });
    const issues = [
      ...lines.flatMap((l) => l.issues as unknown as StoredIssue[]),
    ].map((i) => ({
      ...presentIssue(i as Parameters<typeof presentIssue>[0]),
      ...(i.employeeId ? { employeeName: names.get(i.employeeId) } : {}),
      ...(i.projectId ? { projectName: projects.get(i.projectId) } : {}),
    }));
    return {
      month,
      directionId: run.directionId,
      directionName: run.direction.name,
      run: {
        id: run.id,
        calculatedOn: day(run.calculatedOn),
        rulesVersion: run.rulesVersion,
        inputHash: run.inputHash,
        status: run.status,
      },
      employees,
      issues,
    };
  }
}
