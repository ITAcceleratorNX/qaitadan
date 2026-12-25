import type { PaymentTermResponse } from '../../shared/api/schema';
import { formatMoney } from '../../shared/lib/format';
import { NotSet } from '../../shared/ui/Versions';
import { formatPercent, tierRange, tierUnitName } from '../rates/format';
import { PayRulesText } from '../rates/PayRulesText';
import { isSalary } from './schema';

/** Кому и где действуют условия: у оклада области нет, он один на сотрудника. */
export function scopeText(term: PaymentTermResponse) {
  if (isSalary(term.scheme)) return 'Оклад сотрудника';
  // Без направления — весь Production: «все направления» читалось бы как «и AdWave»
  return [
    term.specialization?.name ?? 'Все специализации',
    term.direction?.name,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Суммы условий одной строкой; пустая — сумм нет (ставка по диапазонам или не задана). */
export function amountsText(term: PaymentTermResponse) {
  return amountParts(term).join(' · ');
}

function amountParts(term: PaymentTermResponse) {
  const money = (value: string) => formatMoney(value, term.currency);
  return [
    term.fixedAmount !== null &&
      (term.scheme === 'MANUAL'
        ? `Справочно ${money(term.fixedAmount)}`
        : `Оклад ${money(term.fixedAmount)} в месяц`),
    term.perProjectAmount !== null &&
      `За проект ${money(term.perProjectAmount)}`,
    term.unitRate !== null &&
      `${money(term.unitRate)} за единицу «${term.workUnit?.name ?? ''}»`,
    term.commissionPercent !== null &&
      `Комиссия ${formatPercent(term.commissionPercent)}`,
    term.plannedProjectsPerPerson !== null &&
      `Проектов в плане: ${term.plannedProjectsPerPerson}`,
  ].filter((part) => part !== false);
}

/** Суммы условий по схеме в валюте API (KZT); пустые — «Не задано», ноль — ноль. */
export function TermAmounts({ term }: { term: PaymentTermResponse }) {
  const money = (value: string) => formatMoney(value, term.currency);
  const parts = amountParts(term);
  return (
    <>
      {parts.length > 0 && <div>{parts.join(' · ')}</div>}
      {term.tiers.length > 0 && (
        <ul className="plain-list">
          {term.tiers.map((tier) => (
            <li key={tier.id}>
              {tierUnitName(term)}: {tierRange(tier)} — {money(tier.rate)}
            </li>
          ))}
        </ul>
      )}
      {parts.length === 0 && term.tiers.length === 0 && <NotSet />}
      <PayRulesText rules={term} />
    </>
  );
}
