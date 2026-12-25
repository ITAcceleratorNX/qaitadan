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
  SALARY_BASE_MISSING:
    'нет базы для доли оклада: окладов или норматива проектов',
  LINES_NEED_REVIEW: 'есть начисления, требующие уточнения',
  MONTH_NOT_CALCULATED: 'месяц ещё не рассчитан',
  SALARY_SPLIT_RULE_MISSING:
    'нет правила, как делить оклад между двумя периодами месяца',
  ADJUSTMENT_PERIOD_AMBIGUOUS: 'неясно, к какому периоду отнести поправку',
  ROLE_NOT_CALCULATED:
    'участнику не начислена оплата: его роли нет в расчёте AdWave',
  ADMIN_BASE_MISSING: 'в финансовом профиле нет плановой выручки',
  ADMIN_SALARY_SPLIT_MISSING:
    'оклад частично в административных расходах, а разбивка не задана',
  PERIOD_UNKNOWN: 'у начисления проекта не указан договорный период',
  COSTS_MISSING: 'нет данных о команде и начислениях',
};

/** Где пользователь исправляет причину. */
export const FIX: Partial<Record<string, string>> = {
  CHECK_MISSING: 'договор или «Данные периода» на вкладке «Основное»',
  PARAMETERS_MISSING: 'Финансы → Настройки',
  ADMIN_BASE_MISSING: 'Финансы → Настройки',
  SALARY_BASE_MISSING: 'условия оплаты AdWave в карточке тимлида',
  LINES_NEED_REVIEW: 'вкладка «Команда» и данные периода',
  MONTH_NOT_CALCULATED: 'Финансы → Зарплата → AdWave → «Рассчитать»',
  ROLE_NOT_CALCULATED: 'Финансы → Зарплата → AdWave → «Поправка или штраф»',
};

export const money = (value: string | null | undefined) =>
  value ? formatMoney(value) : '—';

/** Доля маржи (0.1929…) → «19,3 %». */
export const percent = (value: string | null | undefined) =>
  value ? `${formatQuantity(round(movePoint(value, 2), 1))} %` : '—';

/** Разница маржинальности — в процентных пунктах. */
export const points = (value: string | null | undefined) =>
  value
    ? `${value.startsWith('-') ? '−' : '+'}${formatQuantity(value.replace('-', ''))} п. п.`
    : '—';

/** Факт: посчитан, предварительный (есть неподтверждённые строки) или нет. */
export function ActualState({
  economics: { actual, adwave },
}: {
  economics: Pick<Economics, 'actual' | 'adwave'>;
}) {
  if (actual.status === 'NOT_CALCULATED')
    return <StatusBadge tone="warning">Не рассчитано</StatusBadge>;
  const preliminary = adwave
    ? !adwave.confirmed
    : actual.fotPreliminary && compare(actual.fotPreliminary, '0') > 0;
  if (preliminary) return <StatusBadge tone="info">Предварительно</StatusBadge>;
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
