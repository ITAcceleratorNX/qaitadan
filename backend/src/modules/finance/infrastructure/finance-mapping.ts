import type { Accrual } from '@prisma/client';
import { type AccessContext, P } from '../../../access/policy';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import type { AccrualBasis, AccrualView } from '../application/finance-query';
function basis(snapshot: unknown): AccrualBasis | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot))
    return null;
  const value = (field: string): string | null => {
    const item: unknown = Reflect.get(snapshot, field);
    return typeof item === 'string' ? item : null;
  };
  return {
    scheme: value('scheme'),
    currency: value('currency'),
    fixedAmount: value('fixedAmount'),
    perProjectAmount: value('perProjectAmount'),
    unitRate: value('unitRate'),
    workUnitId: value('workUnitId'),
  };
}
export function presentAccrual(
  access: AccessContext,
  row: Accrual & {
    project: { directionId: string; name: string } | null;
    employee: { fullName: string };
  },
): AccrualView {
  const canReadBasis = access.allows(
    P.ACCRUAL_BASIS_READ,
    row.project?.directionId ?? null,
    { SELF: row.employeeId === access.employeeId },
  );
  return {
    id: row.id,
    employeeId: row.employeeId,
    employeeName: row.employee.fullName,
    projectId: row.projectId,
    projectName: row.project?.name ?? null,
    projectPeriodId: row.projectPeriodId,
    reportingPeriodId: row.reportingPeriodId,
    kind: row.kind,
    status: row.status,
    accrualMonth: utcToBusinessDate(row.accrualMonth),
    amount: row.amount?.toFixed(2) ?? null,
    currency: row.currency,
    fxRate: row.fxRate?.toString() ?? null,
    fxRateDate: row.fxRateDate ? utcToBusinessDate(row.fxRateDate) : null,
    amountKzt: row.amountKzt?.toFixed(2) ?? null,
    blockerCode: row.blockerCode,
    version: row.version,
    createdAt: row.createdAt,
    ...(canReadBasis
      ? {
          paymentTermId: row.paymentTermId,
          taskAcceptanceId: row.taskAcceptanceId,
          adjustsAccrualId: row.adjustsAccrualId,
          basis: basis(row.paymentTermSnapshot),
        }
      : {}),
  };
}
