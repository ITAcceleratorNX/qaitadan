import type { PayrollInputsQuery } from '../application/payroll-inputs-query';
import type { PayrollTerm } from '../domain/payroll-components';
import { volumePercent } from '../domain/pay-percent';

type Row<Method extends 'assignments' | 'employees'> = Awaited<
  ReturnType<PayrollInputsQuery[Method]>
>['items'][number];

/** Суммы оклада и ставки не повторяются: они уже есть в составляющих. */
const presentTerm = (term: PayrollTerm) => ({
  id: term.id,
  scheme: term.scheme,
  currency: term.currency,
  unitRate: term.unitRate,
  workUnitId: term.workUnitId,
  tierBasis: term.tierBasis,
  tiers: term.tiers,
  rateBasis: term.rateBasis,
  payPercentSource: term.payPercentSource,
  overLimitRule: term.overLimitRule,
  commissionPercent: term.commissionPercent,
  commissionBase: term.commissionBase,
  commissionEvent: term.commissionEvent,
  commissionOnProlongation: term.commissionOnProlongation,
});

/** Поля перечислены явно: внутренние данные расчёта в ответ не попадают. */
export const presentInput = (row: Row<'assignments'>) => ({
  asOf: row.asOf,
  rulesVersionId: row.rulesVersionId,
  assignment: row.assignment,
  recipient: row.recipient,
  project: row.project,
  period: row.period,
  percentChoice: row.percentChoice,
  readiness: row.readiness,
  scope: row.scope.map((item) => ({
    scopeItemId: item.scopeItemId,
    itemName: item.itemName,
    workUnitId: item.workUnitId,
    contractPlan: item.contractPlan,
    personalPlan: item.personalPlan,
    accepted: item.accepted,
    reserved: item.reserved,
    sharePercent: volumePercent(item.personalPlan, item.contractPlan),
    completionPercent: volumePercent(item.accepted, item.personalPlan),
  })),
  segments: row.segments.map((segment) => ({
    id: segment.id,
    from: segment.from,
    to: segment.to,
    components: segment.components,
    term: segment.term && presentTerm(segment.term),
    results: segment.results.map((result) => ({
      id: result.id,
      scopeItemId: result.scopeItemId,
      acceptedOn: result.acceptedOn,
      workUnitId: result.workUnitId,
      volume: result.volume,
      paymentTermId: result.paymentTermId,
      items: result.items,
    })),
  })),
});

export const presentEmployeeInput = (row: Row<'employees'>) => ({
  ...row,
  commission: row.commission && presentTerm(row.commission),
});
