import { formatMoney } from '../../shared/lib/format';
import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import type { SelectOption } from '../../shared/ui/Select';
import { useReferences } from '../references/ReferencesContext';
import type { Accrual } from './api';

/** 2026-12-01 → «декабрь 2026». */
export function formatMonth(month: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(`${month}T00:00:00Z`))
    .replace(' г.', '');
}

/** Первое число месяца даты YYYY-MM-DD. */
export const monthOf = (date: string) => `${date.slice(0, 7)}-01`;

/** Месяцы от следующего назад: расчёт обычно идёт за прошедший месяц. */
export function monthOptions(current: string, back = 24): SelectOption[] {
  const [year = 0, month = 1] = current.split('-').map(Number);
  return Array.from({ length: back + 2 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - index, 1));
    const value = date.toISOString().slice(0, 10);
    return { value, label: formatMonth(value) };
  });
}

const STATUS_TONE: Record<string, Tone> = {
  DRAFT: 'info',
  NEEDS_REVIEW: 'warning',
  APPROVED: 'success',
  CANCELLED: 'neutral',
  OPEN: 'info',
  CONFIRMED: 'success',
  CLOSED: 'neutral',
};

export function AccrualStatus({ status }: { status: string }) {
  const { label } = useReferences();
  return (
    <StatusBadge tone={STATUS_TONE[status] ?? 'neutral'}>
      {label('accrualStatus', status)}
    </StatusBadge>
  );
}

export function PeriodStatus({ status }: { status: string }) {
  const { label } = useReferences();
  return (
    <StatusBadge tone={STATUS_TONE[status] ?? 'neutral'}>
      {label('accrualPeriodStatus', status)}
    </StatusBadge>
  );
}

/**
 * Сумма строки. У строки «Требует уточнения» суммы нет: показываем причину, а не 0
 * (ТЗ финансов §7).
 */
export function AccrualAmount({
  accrual,
}: {
  accrual: Pick<Accrual, 'amount' | 'currency' | 'blockerCode'>;
}) {
  const { label } = useReferences();
  if (accrual.amount === null)
    return (
      <span className="hint">
        {accrual.blockerCode
          ? label('accrualBlocker', accrual.blockerCode)
          : 'Не определена'}
      </span>
    );
  return <>{formatMoney(accrual.amount, accrual.currency)}</>;
}

export function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
