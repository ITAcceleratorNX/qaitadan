/** Коды модуля продаж; единый публичный каталог — error-catalog.ts. */
export const SALES_ERRORS = {
  PROPOSAL_CONFIRMATION_REQUIRED: {
    status: 422,
    message:
      'На этапе 1.7 выберите отправленное финальное КП из расчёта и укажите подтверждение клиента',
  },
  PROPOSAL_CONFIRMATION_INVALID: {
    status: 422,
    message:
      'Нужны комментарий клиента и дата подтверждения не позднее сегодняшней',
  },
  PROPOSAL_CALCULATION_IMMUTABLE: {
    status: 422,
    message:
      'Цена и состав взяты из расчёта. Для изменений создайте новую версию расчёта и КП',
  },
  PROPOSAL_CALCULATION_REPLACED: {
    status: 422,
    message:
      'Расчёт заменён новой версией. Создайте КП на основе актуального расчёта',
  },
  PACKAGE_NOT_AVAILABLE: { status: 422, message: 'Выберите действующий пакет' },
  CLIENT_IDENTIFIER_INVALID: {
    status: 422,
    message: 'Проверьте БИН/ИИН: нужны 12 цифр с верной контрольной суммой',
  },
  CLIENT_IDENTIFIER_EXISTS: {
    status: 409,
    message: 'Клиент с таким БИН уже существует',
  },
  CALCULATION_INCOMPLETE: {
    status: 422,
    message:
      'Расчёт неполный: заполните цену, команду и проверьте ставки и финансовый профиль',
  },
  CALCULATION_REQUIRED: {
    status: 422,
    message: 'Сначала зафиксируйте расчёт проекта',
  },
  CALCULATION_STAGE_INVALID: {
    status: 422,
    message: 'Расчёт проекта меняют только на этапах 1.4–1.6 открытой сделки',
  },
  CALCULATION_RESOURCE_INVALID: {
    status: 422,
    message:
      'Проверьте команду: количество 1–100, объём больше нуля, сумма не отрицательная',
  },
  CLIENT_DUPLICATE_HIDDEN: {
    status: 409,
    message:
      'Похожий клиент уже есть в системе, но недоступен вам. Обратитесь к руководителю',
  },
  CLIENT_NOT_AVAILABLE: {
    status: 422,
    message: 'Выберите действующего клиента, к которому у вас есть доступ',
  },
  CONTACT_NOT_AVAILABLE: {
    status: 422,
    message: 'Выберите действующий контакт этого клиента',
  },
  CONTACT_PRIMARY_EXISTS: {
    status: 409,
    message:
      'У клиента уже есть основной контакт. Сначала уберите прежнюю отметку',
  },
  CONTACT_ANONYMIZED: {
    status: 422,
    message: 'Данные контакта обезличены, карточку нельзя изменить',
  },
  CONTACT_ACTIVE: { status: 422, message: 'Сначала отправьте контакт в архив' },
  DEAL_DIRECTION_REQUIRED: {
    status: 422,
    message: 'С этапа расчёта проекта нужно выбрать направление',
  },
  DEAL_RESPONSIBLE_INVALID: {
    status: 422,
    message:
      'Ответственным должен быть действующий РОП с доступом к направлению сделки',
  },
  DEAL_STAGE_INVALID: {
    status: 422,
    message:
      'Этот переход недоступен. Обновите карточку и проверьте текущий этап',
  },
  DEAL_CLOSED: { status: 422, message: 'Сделка закрыта, изменить её нельзя' },
  DEAL_NOTE_EXTERNAL_STAGE: {
    status: 422,
    message: 'Внешние данные отмечаются только на этапах 1.4–1.7',
  },
  DEAL_LOSS_NOT_ALLOWED: {
    status: 422,
    message:
      'Отказ возможен только на этапах 1.1–1.7. На согласовании и после подписания договора отказ недоступен',
  },
  DEAL_LOSS_REASON_REQUIRED: {
    status: 422,
    message: 'Укажите причину отказа и комментарий',
  },
  SENT_PROPOSAL_REQUIRED: {
    status: 422,
    message:
      'Отправьте клиенту индивидуальное КП или отметьте «КП подготовлено вне CRM»',
  },
  FINAL_PROPOSAL_REQUIRED: {
    status: 422,
    message: 'Перед согласованием договора согласуйте финальное КП',
  },
  DEAL_AMOUNT_FROM_PROPOSAL: {
    status: 422,
    message:
      'Сумма сделки взята из согласованного КП. Создайте и согласуйте новую версию',
  },
  PROPOSAL_LOCKED: {
    status: 422,
    message: 'Эта версия КП зафиксирована. Создайте новую версию',
  },
  PROPOSAL_STATE_INVALID: {
    status: 422,
    message: 'Действие недоступно в текущем статусе КП',
  },
  PROPOSAL_ITEMS_REQUIRED: {
    status: 422,
    message: 'Добавьте хотя бы одну позицию КП',
  },
  PROPOSAL_ITEM_INVALID: {
    status: 422,
    message: 'Проверьте источник, количество и единицу объёма позиции КП',
  },
  PROPOSAL_DISCOUNT_INVALID: {
    status: 422,
    message: 'Скидка не может превышать сумму позиций',
  },
  PROPOSAL_AMOUNT_TOO_LARGE: {
    status: 422,
    message:
      'Сумма КП превышает допустимый размер. Проверьте количество, цены и курс',
  },
  EXCHANGE_RATE_REQUIRED: {
    status: 422,
    message: 'Для валютного КП выберите дату с курсом из справочника',
  },
  CATALOG_DIRECTION_MISMATCH: {
    status: 422,
    message: 'Выбранная услуга или пакет не подходит направлению сделки',
  },
} as const satisfies Record<string, { status: number; message: string }>;
