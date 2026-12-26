/** Ошибки задач и календаря; публичный каталог — error-catalog.ts. */
export const WORK_ERRORS = {
  WORK_SOURCE_CLOSED: {
    status: 422,
    message: 'Рабочий контекст завершён или передан на согласование',
  },
  WORK_BINDING_INVALID: {
    status: 422,
    message:
      'Укажите либо сделку, либо проект; позиция объёма требует период проекта',
  },
  TASK_ASSIGNMENT_FORBIDDEN: {
    status: 403,
    message: 'Нельзя поставить задачу этому исполнителю в выбранном контексте',
  },
  TASK_EXECUTION_FORBIDDEN: {
    status: 403,
    message: 'Только действующий исполнитель может изменить полученную задачу',
  },
  TASK_REVIEW_FORBIDDEN: {
    status: 403,
    message:
      'Только текущий постановщик может принять задачу или вернуть на доработку',
  },
  TASK_TRANSITION_INVALID: {
    status: 422,
    message: 'Недопустимый переход статуса задачи',
  },
  TASK_DELETE_FORBIDDEN: {
    status: 422,
    message: 'Удалить можно только неначатую задачу',
  },
  TASK_CLOSED: { status: 422, message: 'Задача уже завершена или отменена' },
  TASK_REASON_REQUIRED: { status: 422, message: 'Укажите причину действия' },
  TASK_VOLUME_INVALID: {
    status: 422,
    message: 'Укажите положительный объём в единице работы задачи',
  },
  TASK_SOURCE_INVALID: {
    status: 422,
    message:
      'Период, позиция и единица работы должны принадлежать проекту задачи',
  },
  TASK_ASSIGNER_AVAILABLE: {
    status: 422,
    message:
      'Постановщик работает и участвует в проекте: проверить задачу может только он',
  },
  TASK_ACCEPTANCE_IMMUTABLE: {
    status: 409,
    message: 'Приёмка и история задачи неизменяемы',
  },
  TASK_ALLOCATION_REQUIRED: {
    status: 422,
    message: 'Сначала распределите объём позиции на назначение исполнителя',
  },
  TASK_ASSIGNMENT_INVALID: {
    status: 422,
    message: 'Назначение должно принадлежать исполнителю задачи в этом проекте',
  },
  TASK_ASSIGNMENT_INACTIVE: {
    status: 422,
    message:
      'Назначение исполнителя не действует на эту дату: переназначьте задачу',
  },
  TASK_PERIOD_INVALID: {
    status: 422,
    message: 'Период позиции не действует на эту дату',
  },
  TASK_VOLUME_OVER_ALLOCATION: {
    status: 422,
    message: 'План больше доступного остатка персонального плана исполнителя',
  },
  TASK_VOLUME_OVER_CONTRACT: {
    status: 422,
    message: 'План больше договорного остатка позиции',
  },
  TASK_VOLUME_OVER_PLAN: {
    status: 422,
    message:
      'Сдано больше плана задачи: увеличьте план в пределах остатка или согласуйте изменение распределения',
  },
  TASK_RESULT_REQUIRED: {
    status: 422,
    message: 'Опишите результат или добавьте ссылку',
  },
  TASK_DURATIONS_REQUIRED: {
    status: 422,
    message:
      'Укажите длительность каждого ролика в секундах: столько строк, сколько сдано',
  },
  TASK_SUBMISSION_IMMUTABLE: {
    status: 409,
    message: 'Сданные версии результата и комментарии не меняются',
  },
  TASK_SUBMISSION_REQUIRED: {
    status: 422,
    message: 'Нет сданной версии результата',
  },
  TASK_FIELDS_LOCKED: {
    status: 409,
    message: 'Задачу на проверке не меняют: сначала примите или верните её',
  },
  TASK_REASSIGN_ON_REVIEW: {
    status: 409,
    message: 'Сначала примите или верните сданную версию',
  },
  EVENT_DATES_INVALID: {
    status: 422,
    message:
      'Время события указано неверно: окончание раньше начала, нет начала или указаны и время, и дни целиком',
  },
  STRATEGY_SESSION_NOT_REQUIRED: {
    status: 422,
    message: 'В этом направлении стратсессия не предусмотрена',
  },
  STRATEGY_SESSION_FORBIDDEN: {
    status: 403,
    message: 'Дату согласует CEO или назначенный операционный маркетолог',
  },
  EVENT_CLOSED: { status: 422, message: 'Событие уже завершено или отменено' },
  EVENT_APPROVAL_REQUIRED: {
    status: 422,
    message: 'Сначала согласуйте дату события',
  },
  EVENT_PARTICIPANT_INVALID: {
    status: 422,
    message:
      'Выберите одного действующего участника; контакт должен относиться к клиенту события',
  },
  TASK_ON_BEHALF_FORBIDDEN: {
    status: 403,
    message:
      'За исполнителя сдаёт только постановщик и только если у исполнителя нет учётной записи',
  },
  TASK_SYSTEM_MANAGED: {
    status: 422,
    message:
      'Задачу стратсессии ведёт пункт проекта: назначьте, перенесите или проведите стратсессию',
  },
  SHOOT_PROJECT_REQUIRED: {
    status: 422,
    message: 'Выезд назначают только у открытой задачи проекта',
  },
  SHOOT_APPROVER_REQUIRED: {
    status: 422,
    message:
      'В проекте нет SMM с учётной записью: выберите согласующего выезда',
  },
  SHOOT_FORBIDDEN: {
    status: 403,
    message: 'Выезд назначают постановщик или исполнитель задачи',
  },
  SHOOT_APPROVE_FORBIDDEN: {
    status: 403,
    message: 'Согласовать выезд может только его согласующий',
  },
  CHANNEL_ADDRESS_REQUIRED: {
    status: 422,
    message: 'Укажите ссылку или внешний идентификатор чата',
  },
} as const;
