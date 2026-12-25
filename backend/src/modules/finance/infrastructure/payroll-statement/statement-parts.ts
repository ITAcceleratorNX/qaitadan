import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../../platform/http/page';
import {
  type PartFilter,
  type StatementPart,
  StatementParts,
} from '../../application/payroll-statement/statement-parts';

@Injectable()
export class PrismaStatementParts extends StatementParts {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async list(filter: PartFilter, page: PageRequest) {
    const db = this.txHost.tx;
    const { skip, take } = pageWindow(page);
    const found = filtered(filter);
    const [items, counted] = await Promise.all([
      db.$queryRaw<StatementPart[]>`
        ${found} ORDER BY part."workMonth", part.key LIMIT ${take} OFFSET ${skip}`,
      db.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total FROM (${found}) AS counted`,
    ]);
    return toPage(items, counted[0].total, page);
  }
}

const day = (column: Prisma.Sql) =>
  Prisma.sql`to_char(${column}, 'YYYY-MM-DD')`;

/**
 * Действующие строки ведомостей направления. Будущая часть нужна, пока её месяц не собран: дальше
 * верна его ведомость, даже если основания в ней уже нет. Из нескольких прошлых берётся последняя.
 */
const partsOf = (directionId: string) => Prisma.sql`
  SELECT DISTINCT ON (l.line_key)
    l.line_key AS key, s.id::text AS "statementId",
    ${day(Prisma.sql`s.month`)} AS "statementMonth",
    s.status::text AS "statementStatus", l.revision, l.kind::text AS kind,
    l.employee_id::text AS "employeeId", l.is_partner AS "isPartner",
    l.project_id::text AS "projectId",
    l.project_period_id::text AS "projectPeriodId",
    l.assignment_id::text AS "assignmentId",
    ${day(Prisma.sql`l.work_month`)} AS "workMonth",
    COALESCE(c.amount, l.amount)::text AS amount,
    CASE
      WHEN l.section <> 'FUTURE' AND s.status IN ('APPROVED', 'CLOSED') THEN 'CONFIRMED'
      WHEN l.section = 'FUTURE' AND c.is_amount_fixed THEN 'FIXED'
      ELSE 'PRELIMINARY'
    END AS confirmation,
    l.accrual_id::text AS "accrualId", a.version AS "accrualVersion",
    ${day(Prisma.sql`c.source_month`)} AS "carriedFrom"
  FROM payroll_statement_lines l
  JOIN payroll_statements s ON s.id = l.statement_id AND s.revision = l.revision
  LEFT JOIN payroll_carryovers c ON c.line_key = l.line_key
  LEFT JOIN accruals a ON a.id = l.accrual_id
  WHERE s.direction_id = ${directionId}::uuid AND l.amount IS NOT NULL
    AND (l.section IN ('CURRENT', 'INCOMING') OR (l.section = 'FUTURE' AND NOT EXISTS (
      SELECT 1 FROM payroll_statements t
      WHERE t.direction_id = s.direction_id AND t.month = l.work_month)))
  ORDER BY l.line_key, l.section = 'FUTURE', s.month DESC`;

function filtered({
  directionId,
  projectId,
  projectPeriodId,
  workMonth,
  confirmation,
}: PartFilter) {
  const where = [
    Prisma.sql`TRUE`,
    ...(projectId ? [Prisma.sql`part."projectId" = ${projectId}`] : []),
    ...(projectPeriodId
      ? [Prisma.sql`part."projectPeriodId" = ${projectPeriodId}`]
      : []),
    ...(workMonth ? [Prisma.sql`part."workMonth" = ${workMonth}`] : []),
    ...(confirmation ? [Prisma.sql`part.confirmation = ${confirmation}`] : []),
  ];
  return Prisma.sql`
    SELECT * FROM (${partsOf(directionId)}) AS part
    WHERE ${Prisma.join(where, ' AND ')}`;
}
