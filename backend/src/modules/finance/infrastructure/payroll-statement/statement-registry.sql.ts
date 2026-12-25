import { Prisma } from '@prisma/client';
import type {
  StatementFilter,
  StatementVersionRef,
} from '../../application/payroll-statement/statement-registry';
import { recipientWhere } from '../production-payroll/payroll-registry.sql';

const sumOf = (condition: Prisma.Sql) =>
  Prisma.sql`COALESCE(sum(l.amount) FILTER (WHERE ${condition}), 0)`;
const accrued = (kinds: Prisma.Sql) =>
  sumOf(Prisma.sql`l.section = 'CURRENT' AND l.kind ${kinds}`);
const countOf = (condition: Prisma.Sql) =>
  Prisma.sql`(count(*) FILTER (WHERE ${condition}))::int`;

/** То же правило, что `hasGaps()` и `isUndecided()` в домене. */
const ISSUE = Prisma.sql`(l.section = 'UNDECIDED'
  OR (l.section IN ('CURRENT', 'INCOMING') AND l.state = 'NEEDS_CLARIFICATION'))`;

/**
 * Получатели версии и их суммы. Общая часть списка и итогов выборки, поэтому итог всегда равен
 * сумме строк. С фильтром по проекту общий оклад в неё не входит.
 */
export function recipientRows(
  { statementId, revision }: StatementVersionRef,
  { recipientType, projectId, section, issues, ...person }: StatementFilter,
) {
  const having = [
    Prisma.sql`TRUE`,
    ...(section
      ? [Prisma.sql`bool_or(l.section = ${section}::"PayrollStatementSection")`]
      : []),
    ...(issues ? [Prisma.sql`bool_or(${ISSUE})`] : []),
  ];
  return Prisma.sql`
    SELECT e.id, e.full_name, l.is_partner,
      ${accrued(Prisma.sql`= 'SALARY'`)} AS salary,
      ${accrued(Prisma.sql`= 'PROJECT_RATE'`)} AS project_rate,
      ${accrued(Prisma.sql`= 'PER_UNIT'`)} AS pieces,
      ${accrued(Prisma.sql`= 'COMMISSION'`)} AS commission,
      ${accrued(Prisma.sql`IN ('ADJUSTMENT', 'BONUS', 'MANUAL')`)} AS adjustments,
      ${sumOf(Prisma.sql`l.section = 'CURRENT'`)} AS accrued,
      ${sumOf(Prisma.sql`l.section = 'INCOMING'`)} AS incoming,
      ${sumOf(Prisma.sql`l.section IN ('CURRENT', 'INCOMING')`)} AS payable,
      ${sumOf(Prisma.sql`l.section = 'FUTURE'`)} AS future,
      ${countOf(ISSUE)} AS issue_count,
      ${countOf(Prisma.sql`l.state = 'AWAITING_EVENT'`)} AS awaiting_count,
      ${countOf(Prisma.sql`l.section = 'SEPARATE'`)} AS separate_count
    FROM payroll_statement_lines l JOIN employees e ON e.id = l.employee_id
    WHERE l.statement_id = ${statementId}::uuid AND l.revision = ${revision}
      ${projectId ? Prisma.sql`AND l.project_id = ${projectId}::uuid` : Prisma.empty}
      ${recipientType ? Prisma.sql`AND l.is_partner = ${recipientType === 'PARTNER'}` : Prisma.empty}
      AND ${recipientWhere(person)}
    GROUP BY e.id, l.is_partner
    HAVING ${Prisma.join(having, ' AND ')}`;
}
