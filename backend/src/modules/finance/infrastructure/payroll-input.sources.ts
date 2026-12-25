import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  businessDateToUtc,
  utcToBusinessDate as day,
} from '../../../platform/time/business-date';
import {
  type BaseTerm,
  type ParticipationSource,
  type PayrollInputFilter,
  PayrollInputSources,
  type PayrollRecipient,
  type StoredChoice,
} from '../application/payroll-input-sources';
import { acceptedResults, among, scopeVolumes } from './payroll-facts';
import { PAYROLL_TERM_SELECT, payrollTerm } from './payroll-terms';

const RECIPIENT = {
  id: true,
  fullName: true,
  category: true,
  isOrganization: true,
} satisfies Prisma.EmployeeSelect;
const recipient = ({
  id,
  ...employee
}: Prisma.EmployeeGetPayload<{
  select: typeof RECIPIENT;
}>): PayrollRecipient => ({ employeeId: id, ...employee });

const SALARY_AND_COMMISSION = [
  'FIXED',
  'FIXED_PLUS_PER_PROJECT',
  'COMMISSION',
] as const;

@Injectable()
export class PrismaPayrollInputSources extends PayrollInputSources {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async participations(filter: PayrollInputFilter) {
    const { during } = filter;
    const period = {
      id: filter.periodId,
      ...(during && {
        startsOn: { lte: businessDateToUtc(during.to) },
        endsOn: { gte: businessDateToUtc(during.from) },
      }),
    };
    const rows = await this.txHost.tx.projectAssignment.findMany({
      where: {
        id: among(filter.assignmentIds),
        employeeId: among(filter.employeeIds),
        stage: 'CONFIRMED',
        // Проекты AdWave считает расчёт 2.2 по своим схемам
        project: {
          id: filter.projectId,
          directionId: filter.directionId,
          direction: { adwavePay: false },
          periods: { some: period },
        },
      },
      select: {
        id: true,
        version: true,
        validFrom: true,
        validTo: true,
        projectRole: {
          select: { id: true, code: true, name: true, specializationId: true },
        },
        employee: { select: RECIPIENT },
        project: {
          select: {
            id: true,
            name: true,
            directionId: true,
            periods: { where: period, orderBy: { startsOn: 'asc' } },
          },
        },
        terms: {
          orderBy: { validFrom: 'asc' },
          select: { id: true, paymentTermId: true, validFrom: true },
        },
      },
      orderBy: [
        { project: { name: 'asc' } },
        { projectId: 'asc' },
        { projectRole: { sortOrder: 'asc' } },
        { validFrom: 'asc' },
        { id: 'asc' },
      ],
    });
    return rows.flatMap(
      ({ project, projectRole: role, employee, terms, ...row }) =>
        (project?.periods ?? []).flatMap((p): ParticipationSource[] =>
          project &&
          // Снятое до начала участие (пустой интервал) в периоды не попадает
          row.validFrom <= p.endsOn &&
          (row.validTo === null ||
            (row.validTo > p.startsOn && row.validTo > row.validFrom))
            ? [
                {
                  assignment: {
                    id: row.id,
                    version: row.version,
                    validFrom: day(row.validFrom),
                    validTo: row.validTo && day(row.validTo),
                    projectRoleId: role.id,
                    roleCode: role.code,
                    roleName: role.name,
                    specializationId: role.specializationId,
                  },
                  recipient: recipient(employee),
                  project: {
                    id: project.id,
                    name: project.name,
                    directionId: project.directionId,
                  },
                  period: {
                    id: p.id,
                    startsOn: day(p.startsOn),
                    endsOn: day(p.endsOn),
                  },
                  terms: terms.map((t) => ({
                    ...t,
                    validFrom: day(t.validFrom),
                  })),
                },
              ]
            : [],
        ),
    );
  }

  volumes(assignmentIds: readonly string[], periodIds: readonly string[]) {
    return scopeVolumes(this.txHost.tx, assignmentIds, periodIds);
  }

  results(assignmentIds: readonly string[], periodIds: readonly string[]) {
    return acceptedResults(this.txHost.tx, assignmentIds, periodIds);
  }

  async choices(assignmentIds: readonly string[]): Promise<StoredChoice[]> {
    if (!assignmentIds.length) return [];
    const rows = await this.txHost.tx.assignmentPayPercent.findMany({
      where: { assignmentId: among(assignmentIds) },
      distinct: ['assignmentId', 'projectPeriodId'],
      orderBy: [
        { assignmentId: 'asc' },
        { projectPeriodId: 'asc' },
        { versionNo: 'desc' },
      ],
      include: { period: { select: { startsOn: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      assignmentId: row.assignmentId,
      periodId: row.projectPeriodId,
      periodStartsOn: day(row.period.startsOn),
      versionNo: row.versionNo,
      source: row.source,
      percent: row.percent?.toString() ?? null,
      reason: row.reason,
    }));
  }

  async terms(ids: readonly string[]) {
    if (!ids.length) return [];
    const rows = await this.txHost.tx.paymentTerm.findMany({
      where: { id: among(ids) },
      select: PAYROLL_TERM_SELECT,
    });
    return rows.map(payrollTerm);
  }

  async baseTerms(employeeIds: readonly string[]): Promise<BaseTerm[]> {
    if (!employeeIds.length) return [];
    const rows = await this.txHost.tx.paymentTerm.findMany({
      where: { employeeId: among(employeeIds), assignmentId: null },
      select: {
        ...PAYROLL_TERM_SELECT,
        employeeId: true,
        specializationId: true,
        directionId: true,
        validFrom: true,
        validTo: true,
      },
      orderBy: [{ validFrom: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      employeeId: row.employeeId,
      specializationId: row.specializationId,
      directionId: row.directionId,
      validFrom: day(row.validFrom),
      validTo: row.validTo && day(row.validTo),
      term: payrollTerm(row),
    }));
  }

  async paidEmployees(directionId: string, date: string) {
    const on = businessDateToUtc(date);
    const rows = await this.txHost.tx.employee.findMany({
      where: {
        isActive: true,
        directions: { some: { directionId } },
        paymentTerms: {
          some: {
            assignmentId: null,
            scheme: { in: [...SALARY_AND_COMMISSION] },
            AND: [
              { OR: [{ directionId: null }, { directionId }] },
              { OR: [{ validTo: null }, { validTo: { gte: on } }] },
            ],
            validFrom: { lte: on },
          },
        },
      },
      select: RECIPIENT,
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
    return rows.map(recipient);
  }
}
