/** Ошибки проектов; публичный каталог — error-catalog.ts. */
export const PROJECT_ERRORS = {
  PROJECT_SIGNED_CONTRACT_REQUIRED: {
    status: 422,
    message:
      'Создайте проект из выигранной сделки с подписанным основным договором',
  },
  PROJECT_LAUNCH_BLOCKED: {
    status: 422,
    message:
      'Проект нельзя запустить: в договоре не хватает данных (список — в details.problems)',
  },
  PROJECT_LAUNCH_START_MISSING: {
    status: 422,
    message: 'В договоре нет даты начала и даты подписания',
  },
  PROJECT_LAUNCH_SCOPE_EMPTY: {
    status: 422,
    message: 'В согласованной версии договора нет позиций работ',
  },
  PROJECT_LAUNCH_UNIT_MISSING: {
    status: 422,
    message: 'У позиции договора с объёмом не указана единица работ',
  },
  PROJECT_ALREADY_EXISTS_FOR_DEAL: {
    status: 409,
    message: 'По этой сделке проект уже создан',
  },
  PROJECT_DIRECTION_MISMATCH: {
    status: 422,
    message:
      'Проект и его документы должны относиться к одной сделке и направлению',
  },
  PROJECT_PERIOD_INVALID: {
    status: 422,
    message: 'Дата окончания периода не может быть раньше начала',
  },
  PROJECT_PERIOD_REQUIRED: {
    status: 422,
    message: 'Укажите даты периода или длительность в версии договора',
  },
  PROJECT_PERIOD_OVERLAP: {
    status: 409,
    message: 'Период пересекается с другим периодом проекта',
  },
  PROJECT_PERIOD_DECIDED: {
    status: 422,
    message: 'По этому периоду уже записано решение о продлении',
  },
  PROJECT_PERIOD_NOT_STARTED: {
    status: 422,
    message:
      'Период ещё не начался: итог пролонгации записывается по идущему периоду',
  },
  PROJECT_CLOSED: {
    status: 422,
    message: 'Проект завершён: изменения недоступны',
  },
  PROJECT_STATUS_INVALID: {
    status: 422,
    message: 'Такой переход статуса проекта недоступен',
  },
  PROJECT_RESPONSIBLE_REQUIRED: {
    status: 422,
    message: 'Сначала назначьте ответственного за проект',
  },
  PROJECT_TEAM_NOT_CONFIRMED: {
    status: 422,
    message: 'Сначала утвердите состав команды',
  },
  PROJECT_TEAM_UNDECIDED: {
    status: 422,
    message: 'Примите решение по каждому кандидату из подбора',
  },
  PROJECT_TEAM_EMPTY: {
    status: 422,
    message: 'Утвердить можно только состав хотя бы из одного участника',
  },
  PROJECT_COMPLEXITY_INVALID: {
    status: 422,
    message: 'Выберите уровень сложности из шкалы направления проекта',
  },
  PROJECT_STRATEGY_SESSION_REQUIRED: {
    status: 422,
    message: 'Сначала проведите стратсессию',
  },
  PROJECT_RESPONSIBLE_INVALID: {
    status: 422,
    message:
      'Выберите действующего ответственного с нужной ролью в направлении проекта',
  },
  PROJECT_DISTRIBUTION_FORBIDDEN: {
    status: 403,
    message:
      'Тимлид назначает только таргетолога своей команды в переданный проект',
  },
  ASSIGNMENT_PAYMENT_TERM_INVALID: {
    status: 422,
    message:
      'Выберите условия оплаты этого сотрудника, действующие на дату назначения',
  },
  ASSIGNMENT_TERM_DATE_INVALID: {
    status: 422,
    message:
      'Дата смены условий — не раньше последней смены и до конца участия в проекте',
  },
  ASSIGNMENT_HANDOVER_OVER_REMAINDER: {
    status: 422,
    message:
      'Передать можно только остаток плана: без принятых работ и незакрытых задач прежнего исполнителя',
  },
  ASSIGNMENT_PAY_PERCENT_INVALID: {
    status: 422,
    message:
      'Значение процента нужно только при ручном вводе: число от 0, до четырёх знаков после точки',
  },
  ASSIGNMENT_PAY_PERCENT_PERIOD_INVALID: {
    status: 422,
    message:
      'Выберите договорный период, в котором сотрудник участвует в проекте',
  },
  ASSIGNMENT_PAY_PERCENT_NOT_USED: {
    status: 422,
    message:
      'Зарплата этого направления считается по схемам AdWave: процент назначения не используется',
  },
  ASSIGNMENT_REPLACEMENT_REASON_REQUIRED: {
    status: 422,
    message: 'Укажите причину замены',
  },
  STRATEGY_SESSION_EXISTS: {
    status: 409,
    message:
      'У проекта уже есть событие стратсессии: перенесите его, а не создавайте новое',
  },
  STRATEGY_SESSION_STATE_INVALID: {
    status: 422,
    message: 'Состояние стратсессии не согласуется с её событием',
  },
  STRATEGY_SESSION_OWNER_REQUIRED: {
    status: 422,
    message:
      'Стратсессию назначают после того, как у проекта появился ответственный',
  },
  PROJECT_ALREADY_CLAIMED: {
    status: 409,
    message: 'Проект уже взял в работу другой тимлид',
  },
  ADWAVE_ROLE_NOT_ALLOWED: {
    status: 422,
    message:
      'В проекте AdWave участвуют только таргетолог, тимлид и копирайтер: оплату других ролей AdWave не считает',
  },
  ASSIGNMENT_EMPLOYEE_INVALID: {
    status: 422,
    message:
      'Выберите действующего сотрудника нужного направления и специализации',
  },
  ASSIGNMENT_PERIOD_INVALID: {
    status: 422,
    message: 'Проверьте срок назначения',
  },
  ASSIGNMENT_OVERLAP: {
    status: 409,
    message: 'У сотрудника уже есть назначение на эту роль в указанный срок',
  },
  ASSIGNMENT_SHARE_EXCEEDED: {
    status: 409,
    message:
      'Сумма долей по роли превышает 100 %. Уменьшите долю или измените даты',
  },
  ASSIGNMENT_SHARE_INVALID: {
    status: 422,
    message:
      'Доля участия — больше 0 и не выше 100 %, до четырёх знаков после запятой',
  },
  ASSIGNMENT_OUTSIDE_PERIOD: {
    status: 422,
    message: 'Даты участия должны лежать внутри периода проекта',
  },
  TRANSFER_INVALID: {
    status: 422,
    message:
      'Передать можно действующее участие с даты после его начала и не больше его доли',
  },
  TRANSFER_KEY_REUSED: {
    status: 409,
    message:
      'Этот ключ повтора уже использован для другой передачи. Обновите форму и повторите',
  },
  PERIOD_TERMINATION_OUTSIDE: {
    status: 422,
    message:
      'Дата расторжения должна быть внутри периода проекта. Исправьте дату',
  },
  PERIOD_FACTS_INVALID: {
    status: 422,
    message: 'Проверьте указанное поле данных периода',
  },
  ASSIGNMENT_CLOSED: {
    status: 422,
    message: 'Назначение уже закрыто. Его история не изменяется',
  },
  PROJECT_SCOPE_INVALID: {
    status: 422,
    message: 'Позиция и назначение должны принадлежать этому проекту',
  },
  PROJECT_SCOPE_VOLUME_INVALID: {
    status: 422,
    message: 'Проверьте распределённый объём и единицу работ',
  },
  PROJECT_SCOPE_BELOW_COMMITTED: {
    status: 422,
    message:
      'Нельзя распределить меньше, чем уже принято и поставлено в работу по задачам',
  },
  PROLONGATION_REASON_REQUIRED: {
    status: 422,
    message: 'Выберите причину непродления проекта',
  },
  ANALYTICS_RANGE_INVALID: {
    status: 422,
    message: 'Период обзора: дата «с» не позже даты «по», не длиннее года',
  },
  PROLONGATION_CALL_REQUIRED: {
    status: 422,
    message: '«Продлён» записывается после проведённого созвона с клиентом',
  },
  PROLONGATION_CALL_INCOMPLETE: {
    status: 422,
    message: 'Для проведённого созвона укажите дату и итоги',
  },
  PROLONGATION_REPORT_URL_INVALID: {
    status: 422,
    message: 'Ссылка на отчёт должна начинаться с http:// или https://',
  },
  PROLONGATION_OWNER_REQUIRED: {
    status: 403,
    message:
      'Итог пролонгации записывает назначенный ответственный направления',
  },
} as const satisfies Record<string, { status: number; message: string }>;
