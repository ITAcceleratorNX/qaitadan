import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  addMonths,
  businessDateToUtc,
  businessDayStart,
  toBusinessDate,
  utcToBusinessDate as day,
} from '../../../../platform/time/business-date';
import {
  type AcceptedPiece,
  type CommissionRow,
  PayrollMonthSources,
  type PayrollScope,
  type SalaryRow,
} from '../../application/production-payroll/payroll-month-sources';
import type { AdjustmentSource } from '../../domain/production-payroll';
import { checkKzt } from '../contract-check';
import { among } from '../payroll-facts';

/** Начало месяца и начало следующего — для колонок с датой. */
const bounds = (month: string) => ({
  first: businessDateToUtc(month),
  next: businessDateToUtc(addMonths(month, 1)),
});
/** Проекты AdWave считает расчёт 2.2 по своим схемам. */
const productionProject = (directionId: string | undefined) => ({
  directionId,
  direction: { adwavePay: false },
});
export const IN_PRODUCTION = {
  some: { direction: { adwavePay: false } },
} satisfies Prisma.EmployeeDirectionListRelationFilter;

@Injectable()
export class PrismaPayrollMonthSources extends PayrollMonthSources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async pieces(directionId: string | undefined, month: string) {
    const rows = await this.txHost.tx.taskAcceptance.findMany({
      where: {
        acceptedAt: {
          gte: businessDayStart(month),
          lt: businessDayStart(addMonths(month, 1)),
        },
        workUnitId: { not: null },
        task: { project: productionProject(directionId) },
      },
      select: {
        id: true,
        employeeId: true,
        assignmentId: true,
        projectPeriodId: true,
        scopeItemId: true,
        paymentTermId: true,
        acceptedAt: true,
        acceptedVolume: true,
        workUnitId: true,
        task: {
          select: { project: { select: { id: true, directionId: true } } },
        },
        submission: {
          select: {
            items: {
              select: { position: true, durationSeconds: true },
              orderBy: { position: 'asc' },
            },
          },
        },
        assignment: {
          select: {
            validFrom: true,
            validTo: true,
            projectRole: { select: { specializationId: true } },
            terms: {
              select: { id: true, paymentTermId: true, validFrom: true },
              orderBy: { validFrom: 'asc' },
            },
          },
        },
      },
      orderBy: [{ acceptedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.flatMap(({ task, assignment, ...row }): AcceptedPiece[] =>
      task.project
        ? [
            {
              employeeId: row.employeeId,
              projectId: task.project.id,
              directionId: task.project.directionId,
              pinnedTermId: row.paymentTermId,
              work: {
                id: row.id,
                assignmentId: row.assignmentId,
                periodId: row.projectPeriodId,
                scopeItemId: row.scopeItemId,
                acceptedOn: toBusinessDate(row.acceptedAt),
                workUnitId: row.workUnitId,
                volume: row.acceptedVolume.toString(),
                items: row.submission.items,
              },
              assignment: assignment && {
                validFrom: day(assignment.validFrom),
                validTo: assignment.validTo && day(assignment.validTo),
                specializationId: assignment.projectRole.specializationId,
                terms: assignment.terms.map((term) => ({
                  ...term,
                  validFrom: day(term.validFrom),
                })),
              },
            },
          ]
        : [],
    );
  }

  async salaries(scope: PayrollScope, month: string): Promise<SalaryRow[]> {
    const { first, next } = bounds(month);
    const leads = await this.adwaveLeads(first, next);
    const rows = await this.txHost.tx.employee.findMany({
      where: {
        // Оклад тимлида AdWave — только в расчёте 2.2 (шкала по числу проектов)
        id: { notIn: leads },
        directions: salaryDirections(scope),
        paymentTerms: { some: salaryTerms(first, next) },
      },
      select: {
        id: true,
        isActive: true,
        directions: {
          where: { direction: { adwavePay: false } },
          orderBy: [
            { direction: { sortOrder: 'asc' } },
            { directionId: 'asc' },
          ],
          select: { directionId: true },
        },
        paymentTerms: {
          where: salaryTerms(first, next),
          orderBy: { validFrom: 'asc' },
        },
        salaryMonthAmounts: {
          where: { month: first },
          orderBy: { versionNo: 'desc' },
          take: 1,
        },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map(({ salaryMonthAmounts: [entered], ...row }) => ({
      employeeId: row.id,
      isActive: row.isActive,
      directionId: row.directions[0]?.directionId ?? null,
      terms: row.paymentTerms.map((term) => ({
        id: term.id,
        currency: term.currency,
        fixedAmount: term.fixedAmount?.toFixed(2) ?? null,
        validFrom: day(term.validFrom),
        validTo: term.validTo && day(term.validTo),
      })),
      entered: entered?.amount
        ? { id: entered.id, amount: entered.amount.toFixed(2) }
        : null,
    }));
  }

  /**
   * Тимлиды AdWave месяца: их оклад по шкале проектов начисляет расчёт 2.2, поэтому общая
   * окладная строка для них не создаётся (решение 19.12.2026, ТЗ 2.2 §1).
   */
  private async adwaveLeads(first: Date, next: Date): Promise<string[]> {
    const db = this.txHost.tx;
    const lead = await db.projectRole.findUnique({
      where: { code: 'TEAM_LEAD' },
      select: { id: true },
    });
    if (!lead) return [];
    const terms = await db.adwaveEmployeeTerm.findMany({
      where: {
        projectRoleId: lead.id,
        direction: { adwavePay: true },
        validFrom: { lt: next },
        OR: [{ validTo: null }, { validTo: { gt: first } }],
      },
      select: { employeeId: true },
      distinct: ['employeeId'],
    });
    return terms.map(({ employeeId }) => employeeId);
  }

  async commissions(directionId: string | undefined, month: string) {
    const { first, next } = bounds(month);
    const rows = await this.txHost.tx.projectPeriod.findMany({
      where: {
        // Договор подписывают и до начала периода, поэтому событие ищется отдельно от дат
        OR: [
          { startsOn: { lt: next } },
          { contractVersion: { contract: { signedOn: { lt: next } } } },
          {
            project: {
              launchedAt: { lt: businessDayStart(addMonths(month, 1)) },
            },
          },
        ],
        project: {
          ...productionProject(directionId),
          deal: {
            responsible: {
              employee: {
                paymentTerms: {
                  some: { scheme: 'COMMISSION', assignmentId: null },
                },
              },
            },
          },
        },
      },
      select: {
        id: true,
        startsOn: true,
        endsOn: true,
        previousPeriodId: true,
        contractVersion: {
          select: {
            amount: true,
            currency: true,
            fxRate: true,
            contract: { select: { signedOn: true } },
          },
        },
        project: {
          select: {
            id: true,
            directionId: true,
            launchedAt: true,
            deal: {
              select: {
                responsible: { select: { employee: { select: { id: true } } } },
              },
            },
          },
        },
        commissionFacts: { orderBy: { versionNo: 'desc' }, take: 1 },
        accruals: {
          where: { kind: 'COMMISSION', status: 'APPROVED' },
          select: { employeeId: true, accrualMonth: true },
        },
      },
      orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
    });
    return rows.flatMap((row): CommissionRow[] => {
      const { project, contractVersion: version, commissionFacts } = row;
      const employeeId = project.deal.responsible.employee?.id;
      // Уже утверждена за другой месяц или другому человеку: вторая выплата невозможна
      const paid = row.accruals.some(
        (accrual) =>
          accrual.employeeId !== employeeId ||
          accrual.accrualMonth.getTime() !== first.getTime(),
      );
      if (!employeeId || paid) return [];
      const [fact] = commissionFacts;
      return [
        {
          employeeId,
          projectId: project.id,
          directionId: project.directionId,
          period: {
            id: row.id,
            from: day(row.startsOn),
            to: day(row.endsOn),
          },
          isProlongation: row.previousPeriodId !== null,
          signedOn: version?.contract.signedOn
            ? day(version.contract.signedOn)
            : null,
          launchedOn: project.launchedAt && toBusinessDate(project.launchedAt),
          contractAmount: checkKzt(version),
          confirmation: fact
            ? {
                id: fact.id,
                clientPaidOn: fact.clientPaidOn && day(fact.clientPaidOn),
                baseAmount: fact.baseAmount?.toFixed(2) ?? null,
              }
            : null,
        },
      ];
    });
  }

  async contractAmount(projectPeriodId: string) {
    const period = await this.txHost.tx.projectPeriod.findUnique({
      where: { id: projectPeriodId },
      select: {
        contractVersion: {
          select: { amount: true, currency: true, fxRate: true },
        },
      },
    });
    return checkKzt(period?.contractVersion ?? null);
  }

  async carried(directionId: string | undefined, month: string) {
    const rows = await this.txHost.tx.payrollCarryover.findMany({
      where: {
        targetMonth: businessDateToUtc(month),
        isAmountFixed: true,
        line: { statementVersion: { statement: { directionId } } },
      },
      select: { lineKey: true, amount: true },
    });
    return new Map(rows.map((row) => [row.lineKey, row.amount.toFixed(2)]));
  }

  async adjustments(
    directionId: string,
    month: string,
    employeeIds: readonly string[],
  ): Promise<AdjustmentSource[]> {
    const rows = await this.txHost.tx.accrual.findMany({
      where: {
        kind: 'ADJUSTMENT',
        status: { not: 'CANCELLED' },
        accrualMonth: businessDateToUtc(month),
        OR: [
          { project: { directionId } },
          {
            projectId: null,
            employee: { directions: { some: { directionId } } },
          },
          // Поправка к окладу видна там же, где сам оклад, — у сотрудников направления
          {
            projectId: null,
            adjustsAccrualId: null,
            employeeId: among(employeeIds),
          },
        ],
      },
      include: {
        correction: {
          select: { lineKey: true, statement: { select: { month: true } } },
        },
        adjusts: {
          select: {
            id: true,
            idempotencyKey: true,
            kind: true,
            status: true,
            accrualMonth: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      accrualId: row.id,
      employeeId: row.employeeId,
      projectId: row.projectId,
      projectPeriodId: row.projectPeriodId,
      assignmentId: row.assignmentId,
      paymentTermId: row.paymentTermId,
      amount: (row.amountKzt ?? row.amount)?.toFixed(2) ?? '0.00',
      reason: row.comment ?? '',
      isApproved: row.status === 'APPROVED',
      source: row.adjusts && {
        id: row.adjusts.id,
        key: row.adjusts.idempotencyKey,
        kind: row.adjusts.kind,
        status: row.adjusts.status,
        month: day(row.adjusts.accrualMonth),
      },
      corrects: row.correction && {
        key: row.correction.lineKey,
        month: day(row.correction.statement.month),
      },
    }));
  }
}

/** Общие окладные условия, у которых есть хотя бы день в месяце. */
const salaryTerms = (first: Date, next: Date) =>
  ({
    assignmentId: null,
    scheme: { in: ['FIXED', 'FIXED_PLUS_PER_PROJECT'] },
    validFrom: { lt: next },
    OR: [{ validTo: null }, { validTo: { gte: first } }],
  }) satisfies Prisma.PaymentTermWhereInput;

/** Оклад принадлежит человеку: направление расчёта определяет только, где он виден. */
export function salaryDirections(
  scope: PayrollScope,
): Prisma.EmployeeDirectionListRelationFilter | undefined {
  if (scope === 'ALL') return undefined;
  return scope === 'OUTSIDE'
    ? { none: IN_PRODUCTION.some }
    : { some: { directionId: scope.directionId } };
}
