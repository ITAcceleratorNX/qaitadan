import { compare } from '../../../shared/lib/decimal';
import { formatQuantity } from '../../../shared/lib/format';
import type { CalculatedPercentResponse } from '../../../shared/api/schema';
import { StatusBadge } from '../../../shared/ui/Feedback';
import type { TeamRow } from '../teamApi';

/** Процент для оплаты; измеренное значение видно, даже если правило его ограничило. */
function percentText({
  readiness,
  payable,
  measured,
}: CalculatedPercentResponse) {
  if (readiness === 'NOT_APPLICABLE') return 'Без процента, полная ставка';
  if (!payable)
    return measured
      ? `Процент не согласован, по факту ${formatQuantity(measured)} %`
      : 'Процент не согласован';
  return measured && compare(measured, payable) !== 0
    ? `К оплате ${formatQuantity(payable)} %, по факту ${formatQuantity(measured)} %`
    : `К оплате ${formatQuantity(payable)} %`;
}

/** Условия участника на сегодня и процент за период; приходит только с правом на оплату. */
export function RateStatusCell({ row }: { row: TeamRow }) {
  const percent = row.payroll?.payPercent;
  return (
    <>
      {row.rateStatus === 'AGREED' ? (
        <StatusBadge tone="success">
          {row.paymentTerm?.individual ? 'Индивидуальная' : 'Согласована'}
        </StatusBadge>
      ) : (
        <StatusBadge tone="warning">Не согласована</StatusBadge>
      )}
      {percent && <div className="muted-line">{percentText(percent)}</div>}
    </>
  );
}
