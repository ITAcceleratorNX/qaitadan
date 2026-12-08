import { utcToBusinessDate } from '../../../platform/time/business-date';

interface DecimalValue {
  toString(): string;
}

interface FinancialParameterRecord {
  id: string;
  name: string;
  directionId: string | null;
  versionNo: number;
  version: number;
  status: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  plannedProjectsCount: number;
  avgAgencyCheck: DecimalValue;
  taxRate: DecimalValue;
  createdById: string;
  createdAt: Date;
  approvedById: string | null;
  approvedAt: Date | null;
  adminItems?: { monthlyAmount: DecimalValue }[];
}

const cents = (value: string) => {
  const [whole, fractional = ''] = value.split('.');
  return (
    BigInt(whole ?? '0') * 100n + BigInt(fractional.padEnd(2, '0').slice(0, 2))
  );
};

const money = (value: bigint) =>
  `${value / 100n}.${(value % 100n).toString().padStart(2, '0')}`;

export function presentParameters(row: FinancialParameterRecord) {
  const averageCheck = cents(row.avgAgencyCheck.toString());
  const monthlyAdminExpenses =
    row.adminItems?.reduce(
      (total, item) => total + cents(item.monthlyAmount.toString()),
      0n,
    ) ?? 0n;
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
    avgAgencyCheck: money(averageCheck),
    taxRate: row.taxRate.toString(),
    currency: 'KZT' as const,
    plannedRevenue: money(averageCheck * BigInt(row.plannedProjectsCount)),
    monthlyAdminExpenses: money(monthlyAdminExpenses),
    createdById: row.createdById,
    createdAt: row.createdAt,
    approvedById: row.approvedById,
    approvedAt: row.approvedAt,
  };
}
