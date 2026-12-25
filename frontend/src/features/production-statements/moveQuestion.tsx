import { sum } from '../../shared/lib/decimal';
import { formatMoney } from '../../shared/lib/format';
import { Detail, formatMonth } from '../accruals/format';
import type { Statement } from './api';

/**
 * Что именно утверждают или закрывают (ТЗ 3.3 §5): решение относится ко всей ведомости, поэтому
 * перед ним видны её размер, сумма и остатки.
 */
export function moveQuestion(
  kind: 'approve' | 'close',
  { directionName, month, revision, totals, isMonthOver }: Statement,
  isFiltered: boolean,
) {
  const { employees, partners } = totals;
  const warnings = [
    isFiltered &&
      'На экране включён отбор. Действие затронет всю ведомость, а не только видимые строки.',
    kind === 'approve' &&
      !isMonthOver &&
      'Месяц ещё не закончился: работы, принятые позже, придётся вносить поправками.',
  ].filter((text) => text !== false);
  return {
    title:
      kind === 'approve'
        ? `Утвердить ведомость за ${formatMonth(month)}?`
        : `Закрыть ${formatMonth(month)}?`,
    message:
      kind === 'approve'
        ? 'Суммы закрепятся. Позднее изменение данных станет расхождением и само их не поменяет.'
        : 'Остатки закрепятся за следующими месяцами. Открыть месяц снова нельзя, исправления — поправкой в открытом месяце.',
    details: (
      <>
        <dl className="detail-grid">
          <Detail label="Направление">{directionName}</Detail>
          <Detail label="Версия">{revision}</Detail>
          <Detail label="Сотрудников">{employees.recipientCount}</Detail>
          <Detail label="К выплате сотрудникам">
            <strong>{formatMoney(employees.payable)}</strong>
          </Detail>
          {partners.recipientCount > 0 && (
            <Detail label={`Партнёры: ${String(partners.recipientCount)}`}>
              {formatMoney(partners.payable)}
            </Detail>
          )}
          <Detail label="Перейдёт в следующие месяцы">
            {formatMoney(sum([employees.future, partners.future]))}
          </Detail>
        </dl>
        {warnings.map((text) => (
          <p key={text} className="hint is-warning">
            {text}
          </p>
        ))}
      </>
    ),
    confirmLabel: kind === 'approve' ? 'Утвердить' : 'Закрыть месяц',
    danger: kind === 'close',
  };
}
