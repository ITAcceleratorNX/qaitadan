/** Подписи расчёта AdWave: компоненты, причины нулей и пропусков, действия. */
export const COMPONENT: Record<string, string> = {
  FIXED: 'Фикса',
  TIKTOK: 'TikTok',
  RENEWAL: 'Пролонгация',
  TEMP_RENEWAL: 'Временная ставка',
  QUALITY: 'Качество',
  KPI: 'Доля KPI',
  THIRD_PERIOD: 'Бонус периода',
  PROJECT_PERCENT: 'Процент от суммы проекта',
};

export const ZERO_REASON: Record<string, string> = {
  PERIOD_NOT_STARTED: 'период ещё не начался',
  PROJECT_AMOUNT_ZERO: 'сумма проекта — 0',
  NOT_APPLICABLE: 'не применяется',
  SERVICE_NOT_TIKTOK: 'услуга без TikTok',
  CHURN_OUR_FAULT: 'клиент ушёл по вине команды',
  TEMPORARY_PROJECT: 'временный проект',
  BONUS_DENIED: 'бонус запрещён',
  NO_KPI_BASE: 'нет суммы KPI',
  NOT_BONUS_PERIOD: 'не 3-й, 6-й… период клиента',
  NO_PROJECTS: 'нет проектов в месяце',
};

export const ISSUE: Record<string, string> = {
  PERIOD_DATES_INVALID: 'Неверные даты периода',
  PROJECT_AMOUNT_MISSING: 'Не указана сумма проекта',
  SERVICE_MISSING: 'Не указана услуга периода',
  RATE_MISSING: 'В условиях нет значения ставки',
  RATE_NOT_FIXED: 'Ставка не закреплена за назначением',
  QUALITY_DECISION_MISSING: 'Нет решения «Начислять бонус»',
  QUALITY_INCOMPLETE: 'Оценка неполная',
  QUALITY_SCALE_MISSING: 'Нет шкалы качества',
  CLIENT_PERIOD_AMBIGUOUS: 'Неясен номер периода клиента',
  SHARE_EXCEEDED: 'Сумма долей выше 100 %',
  CALENDAR_ZERO_DAYS: 'В периоде нет рабочих дней',
  SUSPENSION_RULE_MISSING: 'Нет правила для приостановки проекта',
  SALARY_SCALE_MISSING: 'Нет шкалы оклада тимлида',
  OPENING_BALANCE_UNKNOWN: 'Не внесён входящий остаток прежнего реестра',
  ROLE_NOT_CALCULATED: 'Роли нет в расчёте AdWave',
};

export const ACTION: Record<string, string> = {
  EDIT_PERIOD_FACTS: 'Данные периода в карточке проекта',
  CONFIRM_CLIENT_PERIOD: 'Номер периода клиента в данных периода',
  EDIT_EMPLOYEE_TERMS: 'Условия оплаты в карточке сотрудника',
  RECHECK_RATE: 'Проверить ставку в команде проекта',
  EDIT_QUALITY: 'Оценка качества в команде проекта',
  EDIT_TEAM: 'Доли участников в команде проекта',
  EDIT_CALENDAR: 'Производственный календарь',
  ENTER_OPENING_BALANCE: 'Входящий остаток',
  ADD_ADJUSTMENT: 'Поправка по проекту',
};

export const RUN_STATUS: Record<string, string> = {
  DRAFT: 'Черновик',
  NEEDS_CLARIFICATION: 'Требует уточнения',
  SUPERSEDED: 'Заменён',
};

/** Что изменили: причина автоматического обновления. */
export const CHANGE_SOURCE: Record<string, string> = {
  PROJECT: 'данные проекта',
  TEAM: 'команда проекта',
  PERIOD: 'период или условия проекта',
  QUALITY: 'оценка качества',
  RATE: 'ставка назначения',
  TERMS: 'условия сотрудника',
  SCHEME: 'шаблон условий',
  CALENDAR: 'производственный календарь',
  ADJUSTMENT: 'поправка или штраф',
  OPENING_BALANCE: 'входящий остаток',
  CARRYOVER: 'перенос закрытого месяца',
  DATE: 'фоновая сверка данных',
};

export const issueLabel = (code: string) => ISSUE[code] ?? code;
