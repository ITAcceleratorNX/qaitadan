import { ENUM_LABELS } from '../../directory';
import type {
  CostComponent,
  CostExclusion,
  ProductionMetric,
  ProductionReason,
} from '../domain/production-economics';

/** Подписи выгрузки Production: причина и место, где её исправляют. */
const REASONS: Readonly<Record<string, readonly [string, string]>> = {
  CHECK_MISSING: ['Нет суммы договора или курса', 'Договор проекта'],
  PARAMETERS_MISSING: [
    'Нет финансового профиля',
    'Финансы → Финансовые настройки',
  ],
  ADMIN_BASE_MISSING: [
    'Плановая выручка в финансовом профиле равна нулю',
    'Финансы → Финансовые настройки',
  ],
  COSTS_MISSING: [
    'Нет данных о команде и начислениях',
    'Команда в карточке проекта, затем Финансы → Начисления',
  ],
  LINES_NEED_REVIEW: [
    'Есть начисления, требующие уточнения',
    'Финансы → Начисления',
  ],
  MONTH_NOT_CALCULATED: [
    'Месяц ещё не рассчитан',
    'Финансы → Начисления → «Рассчитать»',
  ],
  SALARY_BASE_MISSING: [
    'Нет норматива проектов у окладного сотрудника',
    'Условия оплаты в карточке сотрудника',
  ],
  SALARY_SPLIT_RULE_MISSING: [
    'Нет правила, как делить оклад между двумя периодами месяца',
    'Нужно решение финансиста',
  ],
  ADMIN_SALARY_SPLIT_MISSING: [
    'Оклад частично в административных расходах, а разбивка не задана',
    'Нужно решение финансиста',
  ],
  PERIOD_UNKNOWN: [
    'У начисления проекта не указан договорный период',
    'Финансы → Начисления',
  ],
  ADJUSTMENT_PERIOD_AMBIGUOUS: [
    'Неясно, к какому периоду отнести поправку',
    'Финансы → Начисления',
  ],
};

export function productionReasonLabel(reason: ProductionReason) {
  const [text, fix] = REASONS[reason.code] ?? [reason.code, ''];
  const issues: Readonly<Record<string, string>> = ENUM_LABELS.accrualBlocker;
  const issue = reason.issue && (issues[reason.issue] ?? reason.issue);
  return {
    text: [
      issue ? `${text}: ${issue}` : text,
      reason.month
        ? `(${reason.month.slice(5, 7)}.${reason.month.slice(0, 4)})`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    fix,
  };
}

export const PRODUCTION_LABELS: Readonly<Record<ProductionMetric, string>> = {
  check: 'Чек',
  fot: 'ФОТ',
  contractors: 'Подряд',
  team: 'Стоимость команды',
  teamConfirmed: 'в том числе подтверждено',
  teamPreliminary: 'в том числе предварительно',
  tax: 'Налог по модели',
  admin: 'Административные расходы',
  cost: 'Себестоимость',
  margin: 'Маржа',
  marginPct: 'Маржинальность',
};

export const COMPONENT_LABELS: Readonly<Record<CostComponent, string>> = {
  SALARY: 'Доля оклада',
  PROJECT_RATE: 'Проектная ставка',
  PER_UNIT: 'Сдельная работа',
  MANUAL: 'Ручное начисление',
  ADJUSTMENT: 'Поправка',
  BONUS: 'Премия',
  COMMISSION: 'Комиссия',
};

export const EXCLUSION_LABELS: Readonly<Record<CostExclusion, string>> = {
  SHARED_MONTH: 'Нет: оклад делят два периода месяца',
  ADMIN_EXPENSES: 'Нет: уже в административных расходах',
  ADMIN_SPLIT_MISSING: 'Нет: часть оклада в административных расходах',
  BONUS_RULE_MISSING: 'Нет: правило учёта премий не утверждено',
  PERIOD_UNKNOWN: 'Нет: период не определён',
};
