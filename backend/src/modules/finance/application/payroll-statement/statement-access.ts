import {
  type AccessContext,
  P,
  type Permission,
} from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../../platform/records';
import type { StatementRights } from '../../domain/payroll-statement';

const INCLUDE = {
  direction: { select: { name: true } },
  approvedBy: { select: { fullName: true } },
  closedBy: { select: { fullName: true } },
} as const;

const findStatement = (db: DatabaseClient, id: string) =>
  db.payrollStatement.findUnique({ where: { id }, include: INCLUDE });
export type StatementRow = NonNullable<
  Awaited<ReturnType<typeof findStatement>>
>;

/**
 * Ведомость видит и меняет только тот, у кого право на всё направление: из суммы целого иначе
 * можно вычесть чужую строку. Чужая и несуществующая отвечают одинаково.
 */
export async function accessibleStatement(
  db: DatabaseClient,
  access: AccessContext,
  permission: Permission,
  id: string,
): Promise<StatementRow> {
  const row = await findStatement(db, id);
  if (!row || !access.allows(permission, row.directionId, {}))
    throw new DomainError('NOT_FOUND');
  return row;
}

/** Каждое решение — отдельное право (ТЗ 3.3 §6). */
export function statementRights(
  access: AccessContext,
  directionId: string,
): StatementRights {
  const can = (permission: Permission) =>
    access.allows(permission, directionId, {});
  return {
    FORM: can(P.ACCRUAL_CALCULATE),
    SUBMIT: can(P.ACCRUAL_STATEMENT_SUBMIT),
    RETURN: can(P.ACCRUAL_STATEMENT_RETURN),
    APPROVE: can(P.ACCRUAL_APPROVE),
    CLOSE: can(P.ACCRUAL_PERIOD_CLOSE),
    // В файле есть основания начислений, поэтому нужны оба права
    EXPORT: can(P.ACCRUAL_EXPORT) && can(P.ACCRUAL_BASIS_READ),
  };
}
