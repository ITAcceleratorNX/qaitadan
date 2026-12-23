import { MoneyDecimal } from '../../../../platform/money/money';

interface Figures {
  readonly fotTotal: string | null;
  readonly taxAmount: string | null;
  readonly adminShare: string | null;
  readonly margin: string | null;
  /** Доля маржи в чеке: 0,18 — это 18 % */
  readonly marginPct: string | null;
}

export interface EconomicsDeviation {
  readonly fotTotal: string | null;
  readonly taxAmount: string | null;
  readonly adminShare: string | null;
  readonly costTotal: string | null;
  readonly margin: string | null;
  /** Разница маржинальности в процентных пунктах */
  readonly marginPoints: string | null;
}

/** Себестоимость плана: сумма сохранённых показателей, без пересчёта плана. */
export const planCost = (plan: {
  readonly fotTotal: string;
  readonly taxAmount: string;
  readonly adminShare: string;
}) =>
  new MoneyDecimal(plan.fotTotal)
    .plus(plan.taxAmount)
    .plus(plan.adminShare)
    .toFixed(2);

/** Факт − план по каждому показателю, который посчитан; плана нет — отклонений нет. */
export function planDeviation(
  plan:
    | (Figures & {
        readonly fotTotal: string;
        readonly taxAmount: string;
        readonly adminShare: string;
        readonly margin: string;
      })
    | null,
  actual: Figures & { readonly costTotal: string | null },
): EconomicsDeviation | null {
  if (!plan) return null;
  const minus = (fact: string | null, planned: string) =>
    fact === null ? null : new MoneyDecimal(fact).minus(planned).toFixed(2);
  return {
    fotTotal: minus(actual.fotTotal, plan.fotTotal),
    taxAmount: minus(actual.taxAmount, plan.taxAmount),
    adminShare: minus(actual.adminShare, plan.adminShare),
    costTotal: minus(actual.costTotal, planCost(plan)),
    margin: minus(actual.margin, plan.margin),
    marginPoints:
      actual.marginPct === null || plan.marginPct === null
        ? null
        : new MoneyDecimal(actual.marginPct)
            .minus(plan.marginPct)
            .times(100)
            .toFixed(2),
  };
}
