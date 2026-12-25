/**
 * Значения, которые агентство не меняет само, и их русские подписи. Фронтенд берёт подписи
 * из API, а не хранит копию; казахские позже добавятся здесь же (§16.2 плана).
 * Совпадение с enum в БД проверяет references.int-spec.ts: payrollComponent и payrollReadiness
 * вычисляются и в БД не хранятся.
 */
export const ENUM_LABELS = {
  taskType: {
    GENERAL: 'Общая задача',
    PROLONGATION_REPORT: 'Отчёт для пролонгации',
    PROLONGATION_CALL: 'Созвон по пролонгации',
    STRATEGY_SESSION: 'Стратсессия',
  },
  taskStatus: {
    ASSIGNED: 'Назначена',
    IN_PROGRESS: 'В работе',
    ON_REVIEW: 'На проверке',
    REWORK: 'На доработке',
    ACCEPTED: 'Принята',
    CANCELLED: 'Отменена',
  },
  eventType: {
    MEETING: 'Встреча',
    CALL: 'Звонок',
    STRATEGY_SESSION: 'Стратсессия',
    REPORT_CALL: 'Созвон по отчёту',
    SHOOT: 'Выезд',
    OTHER: 'Другое',
  },
  eventStatus: {
    PLANNED: 'Предложена дата',
    CONFIRMED: 'Дата согласована',
    COMPLETED: 'Завершено',
    CANCELLED: 'Отменено',
  },
  channelProvider: {
    TELEGRAM: 'Telegram',
    WHATSAPP: 'WhatsApp',
    OTHER: 'Другое',
  },
  projectStatus: {
    TEAM_FORMING: 'Формирование команды',
    PREPARATION: 'Подготовка',
    ACTIVE: 'В работе',
    ON_HOLD: 'На паузе',
    COMPLETED: 'Завершён',
    TERMINATED: 'Прекращён',
  },
  projectPeriodStatus: {
    PLANNED: 'Запланирован',
    ACTIVE: 'В работе',
    COMPLETED: 'Завершён',
  },
  prolongationResult: {
    PENDING: 'Ожидается',
    EXTENDED: 'Продлён',
    NOT_EXTENDED: 'Не продлён',
    NOT_APPLICABLE: 'Не требуется',
  },
  assignmentStage: { PRELIMINARY: 'Предподбор', CONFIRMED: 'Назначен' },
  assignmentEndReason: {
    COMPLETED: 'Завершено',
    REPLACED: 'Замена',
    REMOVED: 'Снят',
    CONVERTED: 'Перенесён в проект',
  },
  contractKind: { CONTRACT: 'Договор', APPENDIX: 'Приложение' },
  contractStatus: {
    DRAFT: 'Черновик',
    ON_APPROVAL: 'На согласовании',
    SIGNED: 'Подписан',
    COMPLETED: 'Завершён',
    TERMINATED: 'Закрыт',
  },
  contractVersionStatus: {
    DRAFT: 'Черновик',
    ON_APPROVAL: 'На согласовании',
    APPROVED: 'Согласована',
    REJECTED: 'Отклонена',
    SUPERSEDED: 'Заменена',
  },
  contractItemSource: {
    SERVICE: 'Услуга',
    PACKAGE: 'Пакет',
    MANUAL: 'Вручную',
  },
  contractApprovalDecision: {
    PENDING: 'Ожидается',
    APPROVED: 'Согласовано',
    REJECTED: 'Отклонено',
  },
  periodUnit: { MONTH: 'Месяц', DAY: 'День' },
  clientType: {
    LEGAL_ENTITY: 'Юридическое лицо',
    SOLE_PROPRIETOR: 'ИП',
    INDIVIDUAL: 'Физическое лицо',
  },
  clientConsentBasis: {
    CONTRACT: 'Договор',
    WRITTEN: 'Письменное согласие',
    OTHER: 'Другое',
  },
  dealStage: {
    NEW_LEAD: '1.1 Новая заявка',
    QUALIFICATION: '1.2 Квалификация',
    FIRST_CALL: '1.3 Первый созвон',
    PROJECT_CALCULATION: '1.4 Расчёт проекта',
    INDIVIDUAL_PROPOSAL: '1.5 Индивидуальное КП',
    SECOND_CALL: '1.6 Второй созвон',
    FINAL_PROPOSAL: '1.7 Финальное КП',
    CONTRACT_APPROVAL: '1.8 Согласование договора',
    CONTRACT_SIGNED: '1.9 Договор подписан',
  },
  dealStatus: { OPEN: 'В работе', WON: 'Выиграна', LOST: 'Отказ' },
  dealNoteKind: {
    NEED: 'Потребность клиента',
    COMMUNICATION: 'Коммуникация',
    EXTERNAL_DATA: 'Внешние данные',
    COMMENT: 'Комментарий',
  },
  proposalKind: {
    GENERAL: 'Общее КП',
    CALCULATION: 'Расчёт',
    INDIVIDUAL: 'Индивидуальное КП',
    FINAL: 'Финальное КП',
  },
  proposalStatus: {
    DRAFT: 'Черновик',
    SENT: 'Отправлено',
    APPROVED: 'Согласовано',
    REJECTED: 'Отклонено',
    SUPERSEDED: 'Заменено новой версией',
  },
  proposalItemSource: {
    SERVICE: 'Услуга',
    PACKAGE: 'Пакет',
    MANUAL: 'Вручную',
  },
  teamAssignmentMode: {
    OPERATIONS_DIRECTOR: 'Команду назначает операционный директор',
    TEAM_LEADS: 'Проекты распределяют тимлиды',
  },
  exchangeRateSource: {
    MANUAL: 'Введён вручную',
    NBRK: 'Нацбанк РК',
  },
  serviceType: {
    MONTHLY: 'Ежемесячная',
    ONE_TIME: 'Разовая',
  },
  packageItemSource: {
    CATALOG: 'Из каталога',
    MANUAL: 'Вручную',
  },
  employeeCategory: {
    STAFF: 'Штатный',
    FREELANCER: 'Фрилансер',
  },
  employeeConsentBasis: {
    EMPLOYMENT_CONTRACT: 'Трудовой договор',
    SERVICE_CONTRACT: 'Договор с исполнителем',
    WRITTEN: 'Письменное согласие',
    OTHER: 'Другое',
  },
  paymentScheme: {
    FIXED: 'Оклад в месяц',
    PER_PROJECT: 'За проект',
    FIXED_PLUS_PER_PROJECT: 'Оклад и доплата за проект',
    PER_UNIT: 'За единицу работы',
    MANUAL: 'Считается вручную',
    COMMISSION: 'Комиссия с продаж',
  },
  paymentRateBasis: {
    CONTRACT_PERIOD: 'За договорный период',
    MONTH: 'За месяц',
  },
  payPercentSource: {
    NOT_APPLIED: 'Без процента, полная ставка',
    PLAN_COMPLETION: 'Выполнение личного плана',
    VOLUME_SHARE: 'Доля работ в проекте',
    MANUAL: 'Вводится вручную',
  },
  overLimitRule: {
    CAP_AT_100: 'Не больше полной ставки',
    ACTUAL: 'По фактическому проценту',
  },
  commissionBase: {
    CONFIRMED_AMOUNT: 'Сумма, подтверждённая финансистом',
    CONTRACT_AMOUNT: 'Сумма договора',
  },
  commissionEvent: {
    CONTRACT_SIGNED: 'Договор подписан',
    PROJECT_LAUNCHED: 'Проект запущен',
    CLIENT_PAID: 'Клиент оплатил',
  },
  accrualKind: {
    SALARY: 'Оклад',
    PROJECT_RATE: 'Ставка за проект',
    PER_UNIT: 'За принятые единицы',
    BONUS: 'Премия',
    MANUAL: 'Ручное начисление',
    ADJUSTMENT: 'Поправка',
    COMMISSION: 'Комиссия',
  },
  accrualStatus: {
    DRAFT: 'Черновик',
    NEEDS_REVIEW: 'Требует уточнения',
    APPROVED: 'Подтверждено',
    CANCELLED: 'Отменено',
  },
  accrualBlocker: {
    RATE_NOT_AGREED: 'Ставка не согласована',
    RATE_CONFLICT: 'На работу подходит несколько тарифов',
    DURATION_MISSING: 'У ролика нет длительности',
    TIER_MISSING: 'Нет тарифа для этого значения',
    UNIT_MISMATCH: 'Единица работы не совпадает с тарифом',
    CALENDAR_NOT_CONFIRMED: 'Производственный календарь месяца не подтверждён',
    START_DATE_MISSING: 'Нет даты старта проекта или назначения',
    SALARY_PARTIAL_MONTH: 'Не внесена сумма оклада за неполный месяц',
    ASSIGNMENT_ENDS_IN_MONTH: 'Остаток договора короче месяца',
    TERMS_CHANGED_IN_MONTH: 'Условия оплаты сменились внутри месяца',
    FX_RATE_MISSING: 'Нет курса валюты на дату',
    PRODUCTION_RUN_REQUIRED: 'Правило оплаты считает расчёт Production',
    TERM_NOT_SELECTED: 'Условия оплаты не выбраны в назначении',
    TERM_AMBIGUOUS: 'Подходит несколько условий оплаты',
    RATE_BASIS_NOT_SET: 'Не указан период ставки',
    PAY_PERCENT_SOURCE_NOT_SET: 'Не выбран источник процента',
    PAY_PERCENT_NOT_SET: 'Не введён процент для оплаты',
    PLAN_IS_ZERO: 'Не распределён личный план',
    PERCENT_UNITS_DIFFER: 'Процент считается по разным единицам',
    OVER_LIMIT_RULE_NOT_SET: 'Не выбрано правило выше 100 %',
    COMMISSION_BASE_NOT_SET: 'Не выбрана база комиссии',
    COMMISSION_EVENT_NOT_SET: 'Не выбрано событие комиссии',
    COMMISSION_PROLONGATION_NOT_SET: 'Не указано, платится ли за продление',
    COMMISSION_BASE_NOT_CONFIRMED: 'Не подтверждена сумма для комиссии',
    SALARY_END_NOT_SET: 'Сотрудник в архиве, а срок оклада не закрыт',
    ADJUSTMENT_SOURCE_LOST: 'Строка, к которой относится поправка, снята',
    NO_WORKING_DAYS: 'В периоде нет рабочих дней: ставку не разделить',
  },
  accrualPeriodStatus: {
    OPEN: 'Открыт',
    CONFIRMED: 'Подтверждён',
    CLOSED: 'Период закрыт',
  },
  paymentTierBasis: {
    VOLUME: 'По объёму',
    ITEM_DURATION: 'По длительности каждого ролика',
  },
  financialParameterStatus: {
    DRAFT: 'Черновик',
    ACTIVE: 'Действует',
    ARCHIVED: 'Архив',
  },
  payrollRuleStatus: {
    DRAFT: 'Черновик',
    PUBLISHED: 'Опубликована',
    ARCHIVED: 'Архив',
  },
  payrollComponent: {
    SALARY: 'Оклад',
    PROJECT_RATE: 'Ставка за проект',
    PER_UNIT: 'Сдельная оплата',
    COMMISSION: 'Комиссия',
  },
  payrollLineState: {
    CALCULATED: 'Рассчитано',
    NEEDS_CLARIFICATION: 'Требует уточнения',
    AWAITING_EVENT: 'Ожидает события',
    NOT_APPLICABLE: 'Не применяется',
  },
  payrollRunStatus: {
    ACTIVE: 'Действующий расчёт',
    SUPERSEDED: 'Заменён новым',
  },
  payrollRunTrigger: {
    MANUAL: 'Вручную',
    AUTO: 'Автоматически',
  },
  payrollChangeSource: {
    PROJECT: 'Проект',
    ASSIGNMENT: 'Назначение',
    PAY_PERCENT: 'Процент оплаты',
    PAYMENT_TERM: 'Условия оплаты',
    ACCEPTANCE: 'Приёмка работы',
    WORK_CALENDAR: 'Производственный календарь',
    PAYROLL_RULES: 'Правила зарплаты',
    COMMISSION: 'Оплата клиента и база комиссии',
    SALARY_AMOUNT: 'Оклад за неполный месяц',
    ADJUSTMENT: 'Поправка',
    SALARY_DIRECTION: 'Направление общего оклада',
    CARRYOVER: 'Перенос остатка',
  },
  payrollStatementStatus: {
    DRAFT: 'Черновик',
    ON_REVIEW: 'На проверке',
    APPROVED: 'Утверждена',
    CLOSED: 'Закрыта',
  },
  payrollStatementSection: {
    CURRENT: 'Начисления месяца',
    INCOMING: 'Входящий остаток',
    FUTURE: 'Будущий остаток',
    SEPARATE: 'Учтён отдельно',
    UNDECIDED: 'Не определено, где учесть оклад',
  },
  payrollStatementAction: {
    FORMED: 'Сформирована',
    REFRESHED: 'Обновлена',
    SUBMITTED: 'Отправлена на проверку',
    RETURNED: 'Возвращена на доработку',
    OUTDATED: 'Вернулась в черновик: изменились данные',
    APPROVED: 'Утверждена',
    CLOSED: 'Месяц закрыт',
  },
  payrollReadiness: {
    READY: 'Готово',
    NEEDS_CLARIFICATION: 'Требует уточнения',
    NOT_APPLICABLE: 'Не применяется',
  },
  payrollCalendar: {
    WEEKDAYS: 'Все будни, пн–пт',
    PRODUCTION_CALENDAR: 'Рабочие дни без праздников',
  },
  partialMonthSalary: {
    WORKING_DAYS: 'Пропорционально рабочим дням',
    MANUAL: 'Сумму вносит финансист',
  },
  percentCarryover: {
    RECALCULATE: 'Посчитать в месяце выплаты',
    FIX_AT_CLOSE: 'Зафиксировать при закрытии',
  },
  manualPercentNextPeriod: {
    REENTER: 'Вносить заново',
    CARRY_OVER: 'Переносить прежний',
  },
  auditAction: {
    CREATE: 'Создание',
    UPDATE: 'Изменение',
    DELETE: 'Удаление',
    STATUS_CHANGE: 'Смена статуса',
    LOGIN: 'Вход',
    LOGIN_FAILED: 'Неудачный вход',
    LOGOUT: 'Выход',
    SESSION_REUSE_DETECTED: 'Повторное использование сессии',
    PASSWORD_CHANGE: 'Смена пароля',
    PASSWORD_RESET: 'Сброс пароля',
  },
  capacityLevel: { JUNIOR: 'Junior', MIDDLE: 'Middle', SENIOR: 'Senior' },
  capacityContext: { EMPLOYEE: 'На сотрудника', PROJECT: 'На проект' },
  capacityPeriodUnit: {
    DAY: 'День',
    WEEK: 'Неделя',
    MONTH: 'Месяц',
    YEAR: 'Год',
  },
  capacityMetric: {
    WORK_UNITS: 'Объём работ',
    MAX_ACTIVE_PROJECTS: 'Проектов одновременно',
    UNITS_PER_MONTH: 'Единиц работ в месяц',
  },
} as const satisfies Record<string, Record<string, string>>;

type Labels = typeof ENUM_LABELS;

/** Допустимое значение, например EnumCode<'serviceType'> = 'MONTHLY' | 'ONE_TIME'. */
export type EnumCode<Name extends keyof Labels> = keyof Labels[Name];

export function enumCodes<Name extends keyof Labels>(
  name: Name,
): EnumCode<Name>[] {
  return Object.keys(ENUM_LABELS[name]) as EnumCode<Name>[];
}

/** Русская подпись значения для файлов и писем; неизвестный код остаётся кодом. */
export function enumLabel(name: keyof Labels, code: string): string {
  const labels: Readonly<Record<string, string>> = ENUM_LABELS[name];
  return labels[code] ?? code;
}
