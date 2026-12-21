import { MoneyDecimal } from '../../../platform/money/money';
import { toTenge, type MonthRun } from '../domain/adwave-payroll';

/**
 * Итоги запуска для панели (ТЗ 2.2 §7): новые части, оклады, штрафы, поправки, входящий
 * остаток, предварительная выплата и остаток на будущие месяцы. Суммируются точные
 * значения, до тенге округляется только итог.
 */
export function totalsOf(run: MonthRun) {
  const sum = (
    pick: (e: MonthRun['employees'][number]) => string | undefined,
  ) =>
    toTenge(
      run.employees.reduce(
        (s, e) => s.plus(pick(e) ?? '0'),
        new MoneyDecimal(0),
      ),
    );
  const future = run.employees.reduce(
    (s, e) => e.future.reduce((t, f) => t.plus(f.amount), s),
    new MoneyDecimal(0),
  );
  return {
    newParts: sum((e) => e.newParts),
    salaries: sum((e) => e.salary?.amount),
    penalties: sum((e) => e.penalties),
    adjustments: sum((e) => e.adjustments),
    incoming: sum((e) => e.incoming),
    monthTotal: sum((e) => e.monthTotal),
    preliminary: sum((e) => e.preliminary),
    future: toTenge(future),
    incompleteEmployees: run.employees.filter((e) => !e.complete).length,
    refunds: run.refunds.map((r) => ({ ...r, amount: toTenge(r.amount) })),
  };
}
