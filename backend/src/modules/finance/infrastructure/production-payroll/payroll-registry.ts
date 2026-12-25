import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type Page,
  type PageRequest,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../../platform/http/page';
import type { DatabaseClient } from '../../../../platform/records';
import { businessDateToUtc } from '../../../../platform/time/business-date';
import {
  PayrollRegistry,
  type RecipientRow,
  type RegistryFilter,
  type RegistryLine,
  type RegistryRun,
} from '../../application/production-payroll/payroll-registry';
import type { BreakdownDetails } from '../../domain/accruals/accrual-line';
import { acceptanceId } from '../../domain/production-payroll';
import {
  LINE_INCLUDE,
  type LineRow,
  presentLine,
  presentPerson,
  presentRecipient,
  presentTotals,
  type PreviousRow,
  type RecipientSqlRow,
  type Task,
  type TotalsRow,
} from './payroll-registry.presenter';
import { previousLines, recipientRows } from './payroll-registry.sql';

/** Строки получателя подряд: сначала общие (оклад), затем по проектам. */
const LINE_ORDER = [
  { employee: { fullName: 'asc' } },
  { employeeId: 'asc' },
  { projectId: { sort: 'asc', nulls: 'first' } },
  { kind: 'asc' },
  { lineKey: 'asc' },
] satisfies Prisma.PayrollRunLineOrderByWithRelationInput[];

@Injectable()
export class PrismaPayrollRegistry extends PayrollRegistry {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async recipients(
    run: RegistryRun,
    filter: RegistryFilter,
    page: PageRequest,
  ): Promise<Page<RecipientRow>> {
    const db = this.txHost.tx;
    const previousId = await this.previousId(run);
    const { skip, take } = pageWindow(page);
    // Прежняя сумма — по проекту, но не по состоянию: оно могло измениться вместе с суммой
    const before = previousId
      ? recipientRows(previousId, { projectId: filter.projectId })
      : null;
    const [rows, counted] = await Promise.all([
      db.$queryRaw<RecipientSqlRow[]>`
        WITH found AS (${recipientRows(run.id, filter)})
        SELECT found.*,
          EXISTS (
            SELECT 1 FROM employee_directions d
            WHERE d.employee_id = found.id
              AND d.direction_id <> ${run.directionId}::uuid
          ) AS is_salary_shared,
          ${before ? Prisma.sql`COALESCE(before.total, 0)` : Prisma.sql`NULL::numeric`} AS previous_total
        FROM found
        ${before ? Prisma.sql`LEFT JOIN (${before}) AS before ON before.id = found.id` : Prisma.empty}
        ORDER BY found.full_name, found.id
        LIMIT ${take} OFFSET ${skip}`,
      db.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total
        FROM (${recipientRows(run.id, filter)}) AS found`,
    ]);
    return toPage(rows.map(presentRecipient), counted[0].total, page);
  }

  async totals(run: RegistryRun, filter: RegistryFilter) {
    const rows = await this.txHost.tx.$queryRaw<TotalsRow[]>`
      SELECT is_partner, count(*)::int AS recipients,
        sum(salary) AS salary, sum(project_rate) AS project_rate,
        sum(pieces) AS pieces, sum(commission) AS commission,
        sum(adjustments) AS adjustments, sum(total) AS total,
        sum(calculated)::int AS calculated,
        sum(needs_clarification)::int AS needs_clarification,
        sum(awaiting_event)::int AS awaiting_event,
        sum(not_applicable)::int AS not_applicable,
        sum(diverging)::int AS diverging
      FROM (${recipientRows(run.id, filter)}) AS found
      GROUP BY is_partner ORDER BY is_partner`;
    return rows.map(presentTotals);
  }

  async previousTotal(run: RegistryRun, filter: RegistryFilter) {
    const previousId = await this.previousId(run);
    if (!previousId) return null;
    const [row] = await this.txHost.tx.$queryRaw<[{ total: Prisma.Decimal }]>`
      SELECT COALESCE(sum(total), 0) AS total
      FROM (${recipientRows(previousId, filter)}) AS found`;
    return row.total.toFixed(2);
  }

  lines(run: RegistryRun, filter: RegistryFilter, page: PageRequest) {
    return this.linePage(run, lineWhere(run.id, filter), page);
  }

  async removedLines(
    run: RegistryRun,
    filter: RegistryFilter,
    page: PageRequest,
  ) {
    const previousId = await this.previousId(run);
    if (!previousId) return toPage<RegistryLine>([], 0, page);
    const current = await this.txHost.tx.payrollRunLine.findMany({
      where: lineWhere(run.id, filter),
      select: { lineKey: true },
    });
    const where = {
      AND: [
        lineWhere(previousId, filter),
        { lineKey: { notIn: current.map(({ lineKey }) => lineKey) } },
      ],
    };
    return this.linePage(null, where, page);
  }

  async options(run: RegistryRun) {
    const db = this.txHost.tx;
    const lines = { some: { runId: run.id } };
    const [projects, recipients] = await Promise.all([
      db.project.findMany({
        where: { payrollLines: lines },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      db.employee.findMany({
        where: { payrollLines: lines },
        select: { id: true, fullName: true, category: true },
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return { projects, recipients: recipients.map(presentPerson) };
  }

  /** `run` = null — отличия от более ранних версий не нужны. */
  private async linePage(
    run: RegistryRun | null,
    where: Prisma.PayrollRunLineWhereInput,
    page: PageRequest,
  ): Promise<Page<RegistryLine>> {
    const { payrollRunLine } = this.txHost.tx;
    const [rows, total] = await Promise.all([
      payrollRunLine.findMany({
        where,
        include: LINE_INCLUDE,
        orderBy: LINE_ORDER,
        ...pageWindow(page),
      }),
      payrollRunLine.count({ where }),
    ]);
    const [tasks, previous] = await Promise.all([
      acceptedTasks(this.txHost.tx, rows),
      run ? this.previous(run, rows) : new Map<string, PreviousRow>(),
    ]);
    return toPage(
      rows.map((row) =>
        presentLine(row, tasks(row), previous.get(row.lineKey)),
      ),
      total,
      page,
    );
  }

  private async previous(run: RegistryRun, rows: readonly LineRow[]) {
    const found = rows.length
      ? await this.txHost.tx.$queryRaw<PreviousRow[]>(
          previousLines(
            { ...run, month: businessDateToUtc(run.month) },
            rows.map(({ lineKey }) => lineKey),
            rows.map(({ lineHash }) => lineHash),
          ),
        )
      : [];
    return new Map(found.map((row) => [row.lineKey, row]));
  }

  private async previousId({ directionId, month, versionNo }: RegistryRun) {
    const row = await this.txHost.tx.payrollRun.findUnique({
      where: {
        directionId_month_versionNo: {
          directionId,
          month: businessDateToUtc(month),
          versionNo: versionNo - 1,
        },
      },
      select: { id: true },
    });
    return row?.id ?? null;
  }
}

/** Задачи, по которым приняты сдельные строки; функция находит задачу строки. */
export async function acceptedTasks(
  db: DatabaseClient,
  rows: readonly Pick<LineRow, 'details'>[],
): Promise<(row: Pick<LineRow, 'details'>) => Task | undefined> {
  const accepted = ({ details }: Pick<LineRow, 'details'>) =>
    acceptanceId(details as unknown as BreakdownDetails);
  const ids = rows.flatMap((row) => accepted(row) ?? []);
  const found = ids.length
    ? await db.taskAcceptance.findMany({
        where: { id: { in: ids } },
        select: { id: true, task: { select: { id: true, title: true } } },
      })
    : [];
  const tasks = new Map<string | null, Task>(found.map((a) => [a.id, a.task]));
  return (row) => tasks.get(accepted(row));
}

function lineWhere(
  runId: string,
  filter: RegistryFilter,
): Prisma.PayrollRunLineWhereInput {
  const { projectId, employeeId, recipientType, q, state, diverges } = filter;
  return {
    runId,
    projectId,
    employeeId,
    state,
    ...(diverges && { diverges: true }),
    employee: {
      fullName: searchFilter(q),
      ...(recipientType === 'PARTNER' && { category: 'FREELANCER' }),
      ...(recipientType === 'EMPLOYEE' && { category: { not: 'FREELANCER' } }),
    },
  };
}
