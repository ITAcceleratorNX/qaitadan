/** Коды документов; публичный каталог — error-catalog.ts. */
export const DOCUMENT_ERRORS = {
  CONTRACT_STATE_INVALID: {
    status: 422,
    message: 'Действие недоступно в текущем статусе договора',
  },
  CONTRACT_DEAL_STAGE_INVALID: {
    status: 422,
    message:
      'Договор создаётся на этапе согласования, приложение — к подписанному договору',
  },
  CONTRACT_PARENT_INVALID: {
    status: 422,
    message: 'Выберите подписанный основной договор этой сделки',
  },
  CONTRACT_VERSION_LOCKED: {
    status: 422,
    message: 'Эта версия зафиксирована. Создайте новую версию договора',
  },
  CONTRACT_VERSION_STATE_INVALID: {
    status: 422,
    message: 'Действие недоступно в текущем статусе версии договора',
  },
  CONTRACT_APPROVAL_REQUIRED: {
    status: 422,
    message: 'Перед подписанием согласуйте актуальную версию договора',
  },
  CONTRACT_REJECTION_REASON_REQUIRED: {
    status: 422,
    message: 'Укажите причину отклонения версии',
  },
  CONTRACT_PERIOD_INVALID: {
    status: 422,
    message: 'Проверьте даты и длительность периода сотрудничества',
  },
  CONTRACT_ITEMS_REQUIRED: {
    status: 422,
    message: 'Добавьте хотя бы одну позицию договора',
  },
  CONTRACT_ITEM_INVALID: {
    status: 422,
    message: 'Проверьте источник, количество и единицу объёма позиции договора',
  },
  CONTRACT_DISCOUNT_INVALID: {
    status: 422,
    message: 'Скидка не может превышать сумму позиций договора',
  },
  CONTRACT_AMOUNT_TOO_LARGE: {
    status: 422,
    message:
      'Сумма договора превышает допустимый размер. Проверьте цены, количество и курс',
  },
  CONTRACT_NUMBER_EXISTS: {
    status: 409,
    message: 'Договор с таким номером уже есть. Укажите другой номер',
  },
  CONTRACT_NUMBER_TOO_LONG: {
    status: 422,
    message:
      'Номер приложения слишком длинный. Проверьте номер основного договора',
  },
  CONTRACT_SIGNED: {
    status: 422,
    message: 'Подписанный договор изменить нельзя. Оформите приложение',
  },
  DOCUMENT_BINDING_REQUIRED: {
    status: 422,
    message: 'Укажите запись, к которой относится файл',
  },
} as const satisfies Record<string, { status: number; message: string }>;
