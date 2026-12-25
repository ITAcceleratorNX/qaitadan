import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type PageRequest,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../../platform/http/page';
import { utcToBusinessDate } from '../../../../platform/time/business-date';
import {
  type StatementFilter,
  StatementRegistry,
  type StatementVersionRef,
} from '../../application/payroll-statement/statement-registry';
import { presentPerson } from '../production-payroll/payroll-registry.presenter';
import { acceptedTasks } from '../production-payroll/payroll-registry';
import {
  presentGroup,
  presentRecipient,
  presentStatementLine,
  STATEMENT_LINE_INCLUDE,
  type StatementGroupRow,
  type StatementRecipientRow,
} from './statement-registry.presenter';
import { recipientRows } from './statement-registry.sql';

/** Строки получателя подряд: сначала общие (оклад), затем по проектам и месяцам. */
const LINE_ORDER = [
  { employee: { fullName: 'asc' } },
  { employeeId: 'asc' },
  { projectId: { sort: 'asc', nulls: 'first' } },
  { workMonth: 'asc' },
  { kind: 'asc' },
  { lineKey: 'asc' },
] satisfies Prisma.PayrollStatementLineOrderByWithRelationInput[];

@Injectable()
export class PrismaStatementRegistry extends StatementRegistry {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async recipients(
    version: StatementVersionRef,
    filter: StatementFilter,
    page: PageRequest,
  ) {
    const db = this.txHost.tx;
    const { skip, take } = pageWindow(page);
    const found = recipientRows(version, filter);
    const [rows, counted] = await Promise.all([
      db.$queryRaw<StatementRecipientRow[]>`
        ${found} ORDER BY e.full_name, e.id, l.is_partner
        LIMIT ${take} OFFSET ${skip}`,
      db.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total FROM (${found}) AS found`,
    ]);
    return toPage(rows.map(presentRecipient), counted[0].total, page);
  }

  async totals(version: StatementVersionRef, filter: StatementFilter) {
    const rows = await this.txHost.tx.$queryRaw<StatementGroupRow[]>`
      SELECT is_partner, count(*)::int AS recipients,
        sum(salary) AS salary, sum(project_rate) AS project_rate,
        sum(pieces) AS pieces, sum(commission) AS commission,
        sum(adjustments) AS adjustments, sum(accrued) AS accrued,
        sum(incoming) AS incoming, sum(payable) AS payable,
        sum(future) AS future, sum(issue_count)::int AS issue_count,
        sum(awaiting_count)::int AS awaiting_count,
        sum(separate_count)::int AS separate_count
      FROM (${recipientRows(version, filter)}) AS found
      GROUP BY is_partner ORDER BY is_partner`;
    return rows.map(presentGroup);
  }

  async lines(
    version: StatementVersionRef,
    filter: StatementFilter,
    page: PageRequest,
  ) {
    const db = this.txHost.tx;
    const where = lineWhere(version, filter);
    const [rows, total] = await Promise.all([
      db.payrollStatementLine.findMany({
        where,
        include: STATEMENT_LINE_INCLUDE,
        orderBy: LINE_ORDER,
        ...pageWindow(page),
      }),
      db.payrollStatementLine.count({ where }),
    ]);
    const [tasks, carryovers] = await Promise.all([
      acceptedTasks(db, rows),
      db.payrollCarryover.findMany({
        where: { lineKey: { in: rows.map(({ lineKey }) => lineKey) } },
      }),
    ]);
    const byKey = new Map(carryovers.map((row) => [row.lineKey, row]));
    return toPage(
      rows.map((row) =>
        presentStatementLine(row, tasks(row), byKey.get(row.lineKey)),
      ),
      total,
      page,
    );
  }

  async options(version: StatementVersionRef) {
    const db = this.txHost.tx;
    const payrollStatementLines = { some: version };
    const [projects, recipients] = await Promise.all([
      db.project.findMany({
        where: { payrollStatementLines },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      db.employee.findMany({
        where: { payrollStatementLines },
        select: { id: true, fullName: true, category: true },
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return { projects, recipients: recipients.map(presentPerson) };
  }

  async compared(version: StatementVersionRef) {
    const rows = await this.txHost.tx.payrollStatementLine.findMany({
      where: version,
      select: {
        lineKey: true,
        kind: true,
        section: true,
        state: true,
        employeeId: true,
        projectId: true,
        workMonth: true,
        amount: true,
        gaps: true,
      },
    });
    return rows.map(({ lineKey, amount, workMonth, ...row }) => ({
      ...row,
      key: lineKey,
      amount: amount?.toFixed(2) ?? null,
      workMonth: utcToBusinessDate(workMonth),
    }));
  }

  async names({
    employees,
    projects,
  }: Parameters<StatementRegistry['names']>[0]) {
    const db = this.txHost.tx;
    const [people, found] = await Promise.all([
      db.employee.findMany({
        where: { id: { in: [...employees] } },
        select: { id: true, fullName: true, category: true },
      }),
      db.project.findMany({
        where: { id: { in: [...projects] } },
        select: { id: true, name: true },
      }),
    ]);
    return {
      recipients: new Map(people.map((row) => [row.id, presentPerson(row)])),
      projects: new Map(found.map((row) => [row.id, row])),
    };
  }
}

function lineWhere(
  version: StatementVersionRef,
  filter: StatementFilter,
): Prisma.PayrollStatementLineWhereInput {
  const { projectId, employeeId, recipientType, q, section, issues } = filter;
  return {
    ...version,
    projectId,
    employeeId,
    section,
    isPartner: recipientType && recipientType === 'PARTNER',
    employee: { fullName: searchFilter(q) },
    // То же правило, что hasGaps() и isUndecided() в домене
    ...(issues && {
      OR: [
        { section: 'UNDECIDED' },
        {
          section: { in: ['CURRENT', 'INCOMING'] },
          state: 'NEEDS_CLARIFICATION',
        },
      ],
    }),
  };
}
