import { type AccessContext, P } from '../../../access/policy';
import { MoneyDecimal } from '../../../platform/money/money';
import { CALCULATION_PROBLEMS } from '../../finance';
import type {
  CalculationResult,
  CalculationView,
} from '../application/calculations.service';
import type {
  CalculationResponse,
  CalculationResultResponse,
} from './dto/calculation-response.dto';

/** Правила мотивации РОП ещё не утверждены (ТЗ §5): не ноль и не произвольный процент. */
export const MOTIVATION_NOT_CONFIGURED = {
  configured: false,
  message: 'Условия мотивации не настроены',
} as const;

const STATUS = {
  DRAFT: 'DRAFT',
  APPROVED: 'FIXED',
  SUPERSEDED: 'SUPERSEDED',
} as const;

/**
 * Поля по правам (ТЗ §7): итоги видит каждый, у кого есть маржа сделки; ставки и оклады
 * строк — только с правом на базовые ставки; финансовый профиль — с правом на параметры.
 */
export function presentResult(
  access: AccessContext,
  result: CalculationResult,
  roleNames: ReadonlyMap<string, string>,
): CalculationResultResponse {
  const rates = access.can(P.BASE_RATES_READ);
  const profile = access.can(P.FINANCE_PARAMETERS_READ) ? result.profile : null;
  const name = (id: string) => roleNames.get(id) ?? '';
  return {
    complete: result.complete,
    negativeMargin: result.negativeMargin,
    problems: result.problems.map((p) => ({
      code: p.code,
      message: CALCULATION_PROBLEMS[p.code],
      projectRoleId: p.projectRoleId ?? null,
      roleName: p.projectRoleId ? name(p.projectRoleId) : null,
    })),
    totals: result.totals && {
      price: result.totals.price,
      fotTotal: result.totals.fotTotal,
      taxAmount: result.totals.taxAmount,
      marginBeforeAdmin: result.totals.marginBeforeAdmin,
      adminShare: result.totals.adminShare,
      costTotal: result.totals.costTotal,
      margin: result.totals.margin,
      marginPct: result.totals.marginPct,
      breakEvenPrice: result.totals.breakEvenPrice,
      formulaVersion: result.totals.formulaVersion,
    },
    lines: result.lines.map((line) => ({
      projectRoleId: line.projectRoleId,
      roleName: name(line.projectRoleId),
      participates: line.participates,
      lineTotal: rates ? money(line.lineTotal) : null,
      salary: rates ? money(line.salary) : null,
      plannedProjects: rates ? line.plannedProjects : null,
      ratePerProject: rates ? money(line.ratePerProject) : null,
      fixedShare: rates ? money(line.fixedShare) : null,
    })),
    profile: profile && {
      ...profile,
      plannedRevenue: new MoneyDecimal(profile.avgAgencyCheck)
        .times(profile.plannedProjectsCount)
        .toFixed(2),
    },
    calculatedAt: result.calculatedAt,
    motivation: MOTIVATION_NOT_CONFIGURED,
  };
}
export function presentCalculation(
  access: AccessContext,
  view: CalculationView,
): CalculationResponse {
  const name = (id: string) => view.roleNames.get(id) ?? '';
  return {
    id: view.id,
    dealId: view.dealId,
    number: view.number,
    status: STATUS[view.status],
    version: view.version,
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    fixedAt: view.lockedAt,
    price: view.inputs.price,
    services: view.inputs.services.map((s) => ({ ...s })),
    resources: view.inputs.resources.map((r) => ({
      projectRoleId: r.projectRoleId,
      roleName: name(r.projectRoleId),
      quantity: r.quantity,
      participates: r.participates,
      units: r.units ?? null,
      manualAmount: r.manualAmount ?? null,
    })),
    result: presentResult(access, view.result, view.roleNames),
  };
}
const money = (value: string) => new MoneyDecimal(value).toFixed(2);
