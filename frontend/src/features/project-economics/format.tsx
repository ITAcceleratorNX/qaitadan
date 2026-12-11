import { compare, movePoint, round } from '../../shared/lib/decimal';
import { formatMoney, formatQuantity } from '../../shared/lib/format';
import { StatusBadge } from '../../shared/ui/Feedback';
import type { Economics } from './api';

/** Почему факт не посчитан: экран называет причину, а не показывает 0. */
export const NOT_CALCULATED: Record<
  NonNullable<Economics['actual']['reasons']>[number],
  string
> = {
  CHECK_MISSING: 'нет суммы договора',
  PARAMETERS_MISSING: 'нет финансового профиля',
  SALARY_BASE_MISSING: 'нет окладов за месяцы участия',
  LINES_NEED_REVIEW: 'есть начисления, требующие уточнения',
};

export const money = (value: string | null | undefined) =>
  value ? formatMoney(value) : '—';

/** Доля маржи (0.1929…) → «19,3 %». */
export const percent = (value: string | null | undefined) =>
  value ? `${formatQuantity(round(movePoint(value, 2), 1))} %` : '—';

/** Отклонение со знаком: «+22 500 ₸» или «−22 500 ₸». */
export function signedMoney(value: string) {
  const sign = compare(value, '0');
  const text = formatMoney(value.replace(/^-/, ''));
  return sign > 0 ? `+${text}` : sign < 0 ? `−${text}` : text;
}

/** Факт: посчитан, предварительный (есть неподтверждённые строки) или нет. */
export function ActualState({ actual }: { actual: Economics['actual'] }) {
  if (actual.status === 'NOT_CALCULATED')
    return <StatusBadge tone="warning">Не рассчитано</StatusBadge>;
  if (actual.fotPreliminary && compare(actual.fotPreliminary, '0') > 0)
    return <StatusBadge tone="info">Предварительно</StatusBadge>;
  return <StatusBadge tone="success">По подтверждённым</StatusBadge>;
}

export function NotCalculatedReasons({
  actual,
}: {
  actual: Economics['actual'];
}) {
  if (actual.status !== 'NOT_CALCULATED') return null;
  return (
    <span className="hint">
      {(actual.reasons ?? []).map((code) => NOT_CALCULATED[code]).join(', ')}
    </span>
  );
}
