import type { Prisma } from '@prisma/client';
import { MoneyDecimal } from '../../../platform/money/money';
import type {
  CalculationInputs,
  CalculationRecord,
  CalculationSnapshot,
} from '../application/calculation.store';

/** Строки БД версии расчёта: КП вида CALCULATION, команда и снимок экономики. */
export const CALCULATION_INCLUDE = {
  items: { orderBy: { lineNo: 'asc' } },
  resources: { orderBy: { lineNo: 'asc' } },
  economicsCalculation: { include: { lines: { orderBy: { id: 'asc' } } } },
} as const satisfies Prisma.ProposalInclude;
type Row = Prisma.ProposalGetPayload<{ include: typeof CALCULATION_INCLUDE }>;

export function snapshotData(
  proposalId: string,
  actorId: string,
  { totals, profile, lines, parameterSetId, calculatedAt }: CalculationSnapshot,
) {
  return {
    proposalId,
    parameterSetId,
    checkAmount: totals.price,
    taxRate: profile.taxRate,
    plannedProjectsCount: profile.plannedProjectsCount,
    avgAgencyCheck: profile.avgAgencyCheck,
    plannedRevenue: totals.plannedRevenue,
    adminExpensesTotal: profile.adminExpensesTotal,
    fotTotal: totals.fotTotal,
    taxAmount: totals.taxAmount,
    adminShare: totals.adminShare,
    margin: totals.margin,
    marginPct: totals.marginRatio,
    formulaVersion: totals.formulaVersion,
    calculatedAt,
    calculatedById: actorId,
    lineCount: lines.length,
    lines: {
      create: lines.map((line) => ({
        projectRoleId: line.projectRoleId,
        participates: line.participates,
        salary: line.salary,
        plannedProjects: line.plannedProjects,
        ratePerProject: line.ratePerProject,
        fixedShare: line.fixedShare,
        lineTotal: line.lineTotal,
      })),
    },
  };
}
export function inputData(inputs: CalculationInputs) {
  return {
    // Цена до заполнения хранится как 0 и читается как «не указана»: в расчёт 0 не попадает.
    totalAmount: inputs.price ?? '0',
    items: {
      create: inputs.services.map((s, index) => ({
        lineNo: index + 1,
        source: 'SERVICE' as const,
        serviceId: s.serviceId,
        name: s.name,
        billingType: s.billingType,
        workUnitId: s.workUnitId,
        volume: s.volume,
        quantity: '1',
        unitPrice: '0',
        totalPrice: '0',
      })),
    },
    resources: {
      create: inputs.resources.map((r, index) => ({
        lineNo: index + 1,
        projectRoleId: r.projectRoleId,
        quantity: r.quantity,
        participates: r.participates,
        units: r.units ?? null,
        manualAmount: r.manualAmount ?? null,
      })),
    },
  };
}
export function toRecord(row: Row): CalculationRecord {
  const price = row.totalAmount.gt(0) ? row.totalAmount.toFixed(2) : null;
  const economics = row.economicsCalculation;
  return {
    id: row.id,
    dealId: row.dealId,
    versionNo: row.versionNo,
    status: row.status as CalculationRecord['status'],
    version: row.version,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lockedAt: row.lockedAt,
    inputs: {
      price,
      services: row.items.flatMap((i) =>
        i.serviceId
          ? [
              {
                serviceId: i.serviceId,
                name: i.name,
                billingType: i.billingType,
                workUnitId: i.workUnitId,
                volume: i.volume?.toString() ?? null,
              },
            ]
          : [],
      ),
      resources: row.resources.map((r) => ({
        projectRoleId: r.projectRoleId,
        quantity: r.quantity,
        participates: r.participates,
        units: r.units?.toString() ?? null,
        manualAmount: r.manualAmount?.toFixed(2) ?? null,
      })),
    },
    snapshot: economics && snapshotOf(economics),
  };
}
function snapshotOf(e: NonNullable<Row['economicsCalculation']>) {
  const price = new MoneyDecimal(e.checkAmount.toString());
  const fot = new MoneyDecimal(e.fotTotal.toString());
  const tax = new MoneyDecimal(e.taxAmount.toString());
  const admin = new MoneyDecimal(e.adminShare.toString());
  const ratio = new MoneyDecimal(e.marginPct?.toString() ?? '0');
  const exactFot = e.lines.reduce(
    (sum, l) => sum.plus(l.lineTotal.toString()),
    new MoneyDecimal(0),
  );
  const denominator = new MoneyDecimal(1)
    .minus(e.taxRate.toString())
    .minus(
      new MoneyDecimal(e.adminExpensesTotal.toString()).div(
        e.plannedRevenue.toString(),
      ),
    );
  return {
    parameterSetId: e.parameterSetId,
    calculatedAt: e.calculatedAt,
    profile: {
      taxRate: e.taxRate.toString(),
      plannedProjectsCount: e.plannedProjectsCount,
      avgAgencyCheck: e.avgAgencyCheck.toFixed(2),
      adminExpensesTotal: e.adminExpensesTotal.toFixed(2),
    },
    totals: {
      price: price.toFixed(2),
      plannedRevenue: e.plannedRevenue.toFixed(2),
      fotTotal: fot.toFixed(2),
      taxAmount: tax.toFixed(2),
      marginBeforeAdmin: price.minus(fot).minus(tax).toFixed(2),
      adminShare: admin.toFixed(2),
      costTotal: fot.plus(tax).plus(admin).toFixed(2),
      margin: e.margin.toFixed(2),
      marginRatio: ratio.toFixed(10),
      marginPct: ratio.times(100).toFixed(2),
      breakEvenPrice: denominator.gt(0)
        ? exactFot.div(denominator).toFixed(2)
        : null,
      formulaVersion: e.formulaVersion,
    },
    lines: e.lines.map((l) => ({
      projectRoleId: l.projectRoleId,
      participates: l.participates,
      salary: l.salary.toFixed(2),
      plannedProjects: l.plannedProjects.toString(),
      ratePerProject: l.ratePerProject.toFixed(2),
      fixedShare: l.fixedShare.toFixed(10),
      lineTotal: l.lineTotal.toFixed(10),
    })),
  };
}
