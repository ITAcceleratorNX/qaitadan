/** Правила и расчёт зарплаты Production (ТЗ 3.1–3.3). */
export const PAYROLL_ERRORS = {
  PAYROLL_RULES_DRAFT_EXISTS: {
    status: 409,
    message:
      'У направления уже есть черновик правил. Измените или опубликуйте его',
  },
  PAYROLL_RULES_MONTH_LOCKED: {
    status: 409,
    message:
      'Этот или более поздний месяц уже подтверждён или закрыт. Выберите месяц после него',
  },
  PAYROLL_RULES_PUBLISHED: {
    status: 409,
    message:
      'Опубликованные правила не меняются. Создайте новую версию с нужного месяца',
  },
  PAYROLL_RUN_OUTDATED: {
    status: 409,
    message:
      'Расчёт уже обновили. Посмотрите новую версию и при необходимости пересчитайте',
  },
  PAYROLL_RECIPIENT_UNAVAILABLE: {
    status: 422,
    message: 'Этот человек не относится к выбранному направлению',
  },
  SALARY_DIRECTION_INVALID: {
    status: 422,
    message: 'Оклад учитывает одно из направлений сотрудника. Выберите его',
  },
  SALARY_DIRECTION_MONTH_LOCKED: {
    status: 409,
    message:
      'Оклад за этот месяц уже в утверждённой ведомости. Выберите более поздний месяц',
  },
  PAYROLL_STATEMENT_NO_RUN: {
    status: 409,
    message: 'Месяц ещё не рассчитан. Сначала рассчитайте его в «Начислениях»',
  },
  PAYROLL_STATEMENT_EMPTY: {
    status: 409,
    message: 'В расчёте месяца нет ни одной строки: формировать нечего',
  },
  PAYROLL_STATEMENT_TRANSITION: {
    status: 409,
    message:
      'Это действие недоступно в текущем статусе ведомости. Обновите страницу',
  },
  PAYROLL_STATEMENT_LOCKED: {
    status: 409,
    message:
      'Ведомость за этот месяц утверждена: суммы в ней не меняются. Оформите поправку в открытом месяце',
  },
  PAYROLL_STATEMENT_OUTDATED: {
    status: 409,
    message:
      'Данные расчёта изменились. Обновите ведомость и проверьте разницу',
  },
  PAYROLL_STATEMENT_BLOCKED: {
    status: 409,
    message:
      'В ведомости есть строки, которые нужно исправить до отправки и утверждения',
  },
  PAYROLL_STATEMENT_SELF_APPROVAL: {
    status: 409,
    message:
      'В ведомости есть ваша строка. По правилам направления её утверждает другой сотрудник',
  },
  PAYROLL_PART_ALREADY_COUNTED: {
    status: 409,
    message:
      'Часть начислений уже учтена в другой ведомости. Обновите ведомость и проверьте, где учтён оклад',
  },
  PAYROLL_CARRYOVER_TARGET_LOCKED: {
    status: 409,
    message:
      'Следующий месяц уже утверждён с другой суммой остатка. Оформите поправку на разницу и закройте месяц снова',
  },
  PAYROLL_CORRECTION_CHANGED: {
    status: 409,
    message:
      'Расхождение изменилось или его уже исправили. Обновите список и проверьте сумму',
  },
  PAYROLL_CORRECTION_MONTH_INVALID: {
    status: 422,
    message: 'Поправку проводят в открытом месяце после месяца расхождения',
  },
  PAYROLL_CORRECTION_MISMATCH: {
    status: 422,
    message:
      'Эта поправка не подходит: получатель, проект и сумма должны совпадать с расхождением',
  },
  PAYROLL_CORRECTION_USED: {
    status: 409,
    message: 'Эта поправка уже закрыла другое расхождение. Выберите другую',
  },
  COMMISSION_PAID_IN_FUTURE: {
    status: 422,
    message: 'Оплату клиента отмечают, когда она уже поступила',
  },
  TIER_DURATION_UNIT_INVALID: {
    status: 422,
    message:
      'Тариф по длительности задают только для единицы работ, у которой при сдаче вводят длительность',
  },
} as const;
