import { sum } from '../../shared/lib/decimal';
import { formatMoney } from '../../shared/lib/format';
import { Detail } from '../accruals/format';
import type { StatementSelection } from './api';

/** Суммы отбора стоят отдельно и названы прямо: утверждают не их (ТЗ 3.3 §5). */
export function SelectionTotals({
  selection: { employees, partners },
}: {
  selection: StatementSelection;
}) {
  return (
    <section className="payroll-summary" aria-label="Итоги отбора">
      <p className="muted-line">Итоги отбора, а не всей ведомости</p>
      <dl className="detail-grid">
        <Detail label="Сотрудников">{employees.recipientCount}</Detail>
        <Detail label="Сотрудники, к выплате">
          <strong>{formatMoney(employees.payable)}</strong>
        </Detail>
        {partners.recipientCount > 0 && (
          <Detail label="Партнёры, к выплате">
            {formatMoney(partners.payable)}
          </Detail>
        )}
        <Detail label="Будущий остаток">
          {formatMoney(sum([employees.future, partners.future]))}
        </Detail>
      </dl>
    </section>
  );
}
