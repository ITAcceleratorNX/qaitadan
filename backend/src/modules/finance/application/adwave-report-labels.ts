/** Подписи выгрузки отчёта AdWave: причины пропусков и место, где их исправляют. */
const REASONS: Readonly<Record<string, readonly [string, string]>> = {
  CHECK_MISSING: [
    'Нет суммы договора',
    'Договор или «Данные периода» в карточке проекта',
  ],
  PARAMETERS_MISSING: ['Нет финансового профиля', 'Финансы → Настройки'],
  ADMIN_BASE_MISSING: [
    'В финансовом профиле нет плановой выручки',
    'Финансы → Настройки',
  ],
  SALARY_BASE_MISSING: [
    'Нет норматива проектов тимлида',
    'Условия оплаты AdWave в карточке тимлида',
  ],
  LINES_NEED_REVIEW: [
    'Есть начисления, требующие уточнения',
    'Команда и данные периода в карточке проекта',
  ],
  MONTH_NOT_CALCULATED: [
    'Месяц ещё не рассчитан',
    'Финансы → Зарплата → AdWave → «Рассчитать»',
  ],
  SALARY_SPLIT_RULE_MISSING: [
    'Нет правила, как делить оклад между двумя периодами месяца',
    'Нужно решение финансиста',
  ],
  ADJUSTMENT_PERIOD_AMBIGUOUS: [
    'Неясно, к какому периоду отнести поправку',
    'Поправки в разделе «Зарплата → AdWave»',
  ],
  ROLE_NOT_CALCULATED: [
    'Участнику проекта не начислена оплата: его роли нет в расчёте AdWave',
    'Поправка по проекту в разделе «Зарплата → AdWave»',
  ],
};

const FACTS = 'Данные периода в карточке проекта';
const QUALITY = 'Оценка качества в команде проекта';
const ISSUES: Readonly<Record<string, readonly [string, string]>> = {
  PERIOD_DATES_INVALID: ['Неверные даты периода', FACTS],
  PROJECT_AMOUNT_MISSING: ['Не указана сумма проекта', FACTS],
  SERVICE_MISSING: ['Не указана услуга периода', FACTS],
  RATE_MISSING: ['Не задана ставка', 'Условия оплаты в карточке сотрудника'],
  RATE_NOT_FIXED: [
    'Ставка не закреплена за назначением',
    'Проверить ставку в команде проекта',
  ],
  QUALITY_DECISION_MISSING: ['Нет решения «Начислять бонус»', QUALITY],
  QUALITY_INCOMPLETE: ['Оценка неполная', QUALITY],
  QUALITY_SCALE_MISSING: [
    'Нет шкалы качества',
    'Условия оплаты в карточке сотрудника',
  ],
  CLIENT_PERIOD_AMBIGUOUS: ['Неясен номер периода клиента', FACTS],
  SHARE_EXCEEDED: [
    'Сумма долей выше 100 %',
    'Доли участников в команде проекта',
  ],
  CALENDAR_ZERO_DAYS: [
    'В периоде нет рабочих дней',
    'Финансы → Настройки → Производственный календарь',
  ],
  SUSPENSION_RULE_MISSING: [
    'Нет правила для приостановки проекта',
    'Нужно решение финансиста',
  ],
  SALARY_SCALE_MISSING: [
    'Нет шкалы оклада тимлида',
    'Условия оплаты в карточке сотрудника',
  ],
  OPENING_BALANCE_UNKNOWN: [
    'Не внесён входящий остаток прежнего реестра',
    'Входящий остаток в разделе «Зарплата → AdWave»',
  ],
};

export function reasonLabel(reason: {
  code: string;
  month?: string;
  issue?: string;
}) {
  const [text, fix] = (reason.issue && ISSUES[reason.issue]) ||
    REASONS[reason.code] ||
    ISSUES[reason.code] || [reason.code, ''];
  return {
    text: reason.month ? `${text} (${reason.month.slice(0, 7)})` : text,
    fix,
  };
}

export const METRIC_LABELS = {
  check: 'Сумма договорных чеков',
  fot: 'ФОТ проекта',
  fotConfirmed: 'в том числе подтверждённый ФОТ',
  fotPreliminary: 'в том числе предварительный ФОТ',
  tax: 'Модельный налог',
  admin: 'Доля административных расходов',
  cost: 'Себестоимость',
  margin: 'Маржа',
  marginPct: 'Маржинальность',
} as const;

export const STATE_LABELS = {
  CURRENT: 'Актуально',
  UPDATING: 'Обновляется',
  OUTDATED: 'Данные устарели',
  NO_DATA: 'Расчётов ещё нет',
} as const;

export const ACCRUAL_STATE_LABELS = {
  CONFIRMED: 'Подтверждено',
  PRELIMINARY: 'Предварительно',
  NEEDS_REVIEW: 'Требует уточнения',
} as const;

export const CARRY_LABELS = {
  CONFIRMED: 'Связь с исходной ведомостью подтверждена',
  SOURCE_NOT_CLOSED: 'Исходный месяц ещё не закрыт',
  SOURCE_MISSING: 'В исходном месяце нет записи о переносе',
  AMOUNT_DIFFERS: 'Сумма отличается от исходной ведомости',
  NOT_IN_MONTH: 'Перенос записан, но в этом месяце его нет',
} as const;

export const STATEMENT_LABELS: Readonly<Record<string, string>> = {
  DRAFT: 'Черновик',
  ON_REVIEW: 'На проверке',
  APPROVED: 'Утверждена',
  CLOSED: 'Закрыта',
};
