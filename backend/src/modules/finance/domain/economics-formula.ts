import { MoneyDecimal } from '../../../platform/money/money';
import { DomainError } from '../../../platform/errors/domain-error';

export interface EconomicsRoleInput {
  readonly participates: boolean;
  readonly salary: string;
  readonly plannedProjects: string;
  readonly ratePerProject: string;
}
export interface EconomicsInput {
  readonly checkAmount: string;
  readonly taxRate: string;
  readonly plannedProjectsCount: string;
  readonly avgAgencyCheck: string;
  readonly adminExpensesTotal: string;
  readonly roles: readonly EconomicsRoleInput[];
}
export const ECONOMICS_FORMULA_VERSION = 'excel-v1';

/** Строгий числовой вход домена, без преобразования денег в Number. */
export function financeDecimal(value: string, nonnegative = true) {
  try {
    const result = new MoneyDecimal(value);
    if (result.isFinite() && (!nonnegative || result.gte(0))) return result;
  } catch {
    /* Ошибка парсинга тоже становится доменной. */
  }
  throw new DomainError('FINANCE_INPUT_INVALID');
}

/** Excel «Юнит-экономика», E10:G20 и B24:C29. Округление только конечных сумм. */
export function economicsFormula(input: EconomicsInput) {
  const check = financeDecimal(input.checkAmount);
  const taxRate = financeDecimal(input.taxRate);
  const projects = financeDecimal(input.plannedProjectsCount);
  const average = financeDecimal(input.avgAgencyCheck);
  if (projects.lte(0) || average.lte(0) || taxRate.gt(1))
    throw new DomainError('FINANCE_INPUT_INVALID');
  const lines = input.roles.map((role) => {
    const salary = financeDecimal(role.salary);
    const count = financeDecimal(role.plannedProjects, false);
    const rate = financeDecimal(role.ratePerProject);
    const fixedShare = count.gt(0) ? salary.div(count) : new MoneyDecimal(0);
    return {
      fixedShare,
      lineTotal: role.participates
        ? fixedShare.plus(rate)
        : new MoneyDecimal(0),
    };
  });
  const fot = lines.reduce(
    (sum, line) => sum.plus(line.lineTotal),
    new MoneyDecimal(0),
  );
  const revenue = projects.times(average);
  const tax = check.times(taxRate);
  const admin = check
    .times(financeDecimal(input.adminExpensesTotal))
    .div(revenue);
  const margin = check.minus(fot).minus(tax).minus(admin);
  return {
    formulaVersion: ECONOMICS_FORMULA_VERSION,
    plannedRevenue: revenue.toFixed(2),
    fotTotal: fot.toFixed(2),
    taxAmount: tax.toFixed(2),
    adminShare: admin.toFixed(2),
    margin: margin.toFixed(2),
    marginPct: check.gt(0) ? margin.div(check).toFixed(10) : null,
    lines: lines.map((line) => ({
      fixedShare: line.fixedShare.toFixed(10),
      lineTotal: line.lineTotal.toFixed(10),
    })),
  };
}
