import type { Prisma } from '@prisma/client';
import type { PayrollTerm } from '../domain/payroll-components';

export const PAYROLL_TERM_SELECT = {
  id: true,
  scheme: true,
  currency: true,
  fixedAmount: true,
  perProjectAmount: true,
  unitRate: true,
  workUnitId: true,
  tierBasis: true,
  tiers: { orderBy: { fromVolume: 'asc' } },
  rateBasis: true,
  payPercentSource: true,
  overLimitRule: true,
  commissionPercent: true,
  commissionBase: true,
  commissionEvent: true,
  commissionOnProlongation: true,
} satisfies Prisma.PaymentTermSelect;
type Row = Prisma.PaymentTermGetPayload<{ select: typeof PAYROLL_TERM_SELECT }>;

const money = (value: Prisma.Decimal | null) => value?.toFixed(2) ?? null;

export const payrollTerm = (row: Row): PayrollTerm => ({
  id: row.id,
  scheme: row.scheme,
  currency: row.currency,
  fixedAmount: money(row.fixedAmount),
  perProjectAmount: money(row.perProjectAmount),
  unitRate: money(row.unitRate),
  workUnitId: row.workUnitId,
  tierBasis: row.tierBasis,
  tiers: row.tiers.map((tier) => ({
    fromVolume: tier.fromVolume.toString(),
    toVolume: tier.toVolume?.toString() ?? null,
    fromInclusive: tier.fromInclusive,
    toInclusive: tier.toInclusive,
    rate: tier.rate.toFixed(2),
  })),
  rateBasis: row.rateBasis,
  payPercentSource: row.payPercentSource,
  overLimitRule: row.overLimitRule,
  commissionPercent: row.commissionPercent?.toString() ?? null,
  commissionBase: row.commissionBase,
  commissionEvent: row.commissionEvent,
  commissionOnProlongation: row.commissionOnProlongation,
});
