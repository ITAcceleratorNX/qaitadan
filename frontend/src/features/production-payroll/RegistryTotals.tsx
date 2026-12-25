import { formatMoney, signedMoney } from '../../shared/lib/format';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Detail } from '../accruals/format';
import type { Totals } from './api';

/** Почему строки не вошли в сумму: слова вместо одного общего числа. */
const excludedText = (t: Totals) =>
  [
    t.needsClarification > 0 &&
      `требуют уточнения — ${String(t.needsClarification)}`,
    t.awaitingEvent > 0 && `ждут события — ${String(t.awaitingEvent)}`,
    t.notApplicable > 0 && `не применяются — ${String(t.notApplicable)}`,
  ]
    .filter(Boolean)
    .join(', ');

/**
 * Итоги всей выборки, а не одной страницы. Общие оклады стоят отдельно от переменной части
 * направления, партнёры — отдельно от сотрудников (ТЗ 3.2 §7).
 */
export function RegistryTotals({
  totals: t,
  hasSalary,
}: {
  totals: Totals;
  /** В отборе по проекту общих окладов нет */
  hasSalary: boolean;
}) {
  return (
    <section className="payroll-summary" aria-label="Итоги начислений">
      <div className="payroll-summary-head">
        {!t.isComplete && (
          <StatusBadge tone="warning">Неполный итог</StatusBadge>
        )}
        {t.diverging > 0 && (
          <StatusBadge tone="danger">
            Расходится с утверждённой: {t.diverging}
          </StatusBadge>
        )}
        <span className="muted-line">
          {t.excluded === 0
            ? 'Все строки вошли в сумму'
            : `Не вошли в сумму: ${excludedText(t)}`}
        </span>
      </div>
      <dl className="detail-grid">
        <Detail label="Рассчитано всего">
          <strong>{formatMoney(t.total)}</strong>
          {t.change !== null && (
            <div className="muted-line">
              {signedMoney(t.change)} к прежней версии
            </div>
          )}
        </Detail>
        <Detail
          label={
            hasSalary ? 'Сотрудники: переменная часть' : 'Сотрудники по проекту'
          }
        >
          {formatMoney(t.employees.variable)}
        </Detail>
        {hasSalary && (
          <Detail label="Сотрудники: общие оклады">
            {formatMoney(t.employees.salary)}
          </Detail>
        )}
        {t.partners.recipientCount > 0 && (
          <Detail label="Партнёры">{formatMoney(t.partners.total)}</Detail>
        )}
      </dl>
    </section>
  );
}
