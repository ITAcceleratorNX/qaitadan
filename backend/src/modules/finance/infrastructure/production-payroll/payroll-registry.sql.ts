import { Prisma } from '@prisma/client';
import type { RegistryFilter } from '../../application/production-payroll/payroll-registry';

/** Условия на получателя; состояние строк проверяется после группировки. */
export function recipientWhere({
  employeeId,
  recipientType,
  q,
}: RegistryFilter) {
  const text = q?.trim();
  return Prisma.join(
    [
      Prisma.sql`TRUE`,
      ...(employeeId ? [Prisma.sql`e.id = ${employeeId}::uuid`] : []),
      ...(recipientType
        ? [
            Prisma.sql`(e.category = 'FREELANCER') = ${recipientType === 'PARTNER'}`,
          ]
        : []),
      // position, а не ILIKE: «%» и «_» в запросе — обычные символы
      ...(text
        ? [Prisma.sql`position(lower(${text}) IN lower(e.full_name)) > 0`]
        : []),
    ],
    ' AND ',
  );
}

const amountOf = (kinds: Prisma.Sql) =>
  Prisma.sql`COALESCE(sum(l.amount) FILTER (WHERE l.kind ${kinds}), 0)`;
const linesIn = (state: string) =>
  Prisma.sql`(count(*) FILTER (WHERE l.state = ${state}::"PayrollLineState"))::int`;

/**
 * Получатели версии: суммы по видам и число строк в каждом состоянии. Общая часть списка и
 * итогов, поэтому итог всегда равен сумме строк.
 */
export function recipientRows(runId: string, filter: RegistryFilter) {
  const having = [
    Prisma.sql`TRUE`,
    ...(filter.state ? [Prisma.sql`${linesIn(filter.state)} > 0`] : []),
    ...(filter.diverges ? [Prisma.sql`bool_or(l.diverges)`] : []),
  ];
  return Prisma.sql`
    SELECT e.id, e.full_name, e.category = 'FREELANCER' AS is_partner,
      ${amountOf(Prisma.sql`= 'SALARY'`)} AS salary,
      ${amountOf(Prisma.sql`= 'PROJECT_RATE'`)} AS project_rate,
      ${amountOf(Prisma.sql`= 'PER_UNIT'`)} AS pieces,
      ${amountOf(Prisma.sql`= 'COMMISSION'`)} AS commission,
      ${amountOf(Prisma.sql`IN ('ADJUSTMENT', 'BONUS', 'MANUAL')`)} AS adjustments,
      COALESCE(sum(l.amount), 0) AS total,
      ${linesIn('CALCULATED')} AS calculated,
      ${linesIn('NEEDS_CLARIFICATION')} AS needs_clarification,
      ${linesIn('AWAITING_EVENT')} AS awaiting_event,
      ${linesIn('NOT_APPLICABLE')} AS not_applicable,
      (count(*) FILTER (WHERE l.diverges))::int AS diverging
    FROM payroll_run_lines l JOIN employees e ON e.id = l.employee_id
    WHERE l.run_id = ${runId}::uuid
      ${filter.projectId ? Prisma.sql`AND l.project_id = ${filter.projectId}::uuid` : Prisma.empty}
      AND ${recipientWhere(filter)}
    GROUP BY e.id
    HAVING ${Prisma.join(having, ' AND ')}`;
}

/** Строки, у которых в более ранней версии было другое содержание: берётся последняя такая. */
export const previousLines = (
  run: { directionId: string; month: Date; versionNo: number },
  keys: readonly string[],
  hashes: readonly string[],
) => Prisma.sql`
  SELECT DISTINCT ON (l.line_key)
    l.line_key AS "lineKey", r.version_no AS "versionNo",
    l.state::text AS state, l.amount
  FROM payroll_run_lines l
  JOIN payroll_runs r ON r.id = l.run_id
  JOIN unnest(${[...keys]}::text[], ${[...hashes]}::text[]) AS current(key, hash)
    ON current.key = l.line_key AND current.hash <> l.line_hash
  WHERE r.direction_id = ${run.directionId}::uuid AND r.month = ${run.month}::date
    AND r.version_no < ${run.versionNo}
  ORDER BY l.line_key, r.version_no DESC`;
