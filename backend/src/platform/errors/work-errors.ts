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
      'Передать задачу можно только от уволенного или отключённого постановщика',
  },
  TASK_ACCEPTANCE_IMMUTABLE: {
    status: 409,
    message: 'Приёмка и история задачи неизменяемы',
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
  CHANNEL_ADDRESS_REQUIRED: {
    status: 422,
    message: 'Укажите ссылку или внешний идентификатор чата',
  },
} as const;
