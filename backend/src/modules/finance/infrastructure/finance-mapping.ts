import type { Accrual, FinancialParameterSet } from '@prisma/client';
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
  row: Accrual & { project: { directionId: string } | null },
): AccrualView {
  const canReadBasis = access.allows(
    P.ACCRUAL_BASIS_READ,
    row.project?.directionId ?? null,
    { SELF: row.employeeId === access.employeeId },
  );
  return {
    id: row.id,
    employeeId: row.employeeId,
    projectId: row.projectId,
    projectPeriodId: row.projectPeriodId,
    reportingPeriodId: row.reportingPeriodId,
    kind: row.kind,
    status: row.status,
    accrualMonth: utcToBusinessDate(row.accrualMonth),
    amount: row.amount.toFixed(2),
    currency: row.currency,
    fxRate: row.fxRate?.toString() ?? null,
    fxRateDate: row.fxRateDate ? utcToBusinessDate(row.fxRateDate) : null,
    amountKzt: row.amountKzt.toFixed(2),
    version: row.version,
    createdAt: row.createdAt,
    ...(canReadBasis
      ? {
          paymentTermId: row.paymentTermId,
          taskAcceptanceId: row.taskAcceptanceId,
          reversesAccrualId: row.reversesAccrualId,
          basis: basis(row.paymentTermSnapshot),
        }
      : {}),
  };
}
export function presentParameters(row: FinancialParameterSet) {
  return {
    id: row.id,
    name: row.name,
    directionId: row.directionId,
    versionNo: row.versionNo,
    version: row.version,
    status: row.status,
    effectiveFrom: utcToBusinessDate(row.effectiveFrom),
    effectiveTo: row.effectiveTo ? utcToBusinessDate(row.effectiveTo) : null,
    plannedProjectsCount: row.plannedProjectsCount,
    avgAgencyCheck: row.avgAgencyCheck.toFixed(2),
    taxRate: row.taxRate.toString(),
  };
}
