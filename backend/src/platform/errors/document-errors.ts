/** Коды документов; публичный каталог — error-catalog.ts. */
export const DOCUMENT_ERRORS = {
  DOCUMENT_FILE_INVALID: {
    status: 422,
    message:
      'Разрешены безопасные PDF и DOCX до 5 МБ. Проверьте содержимое файла',
  },
  DOCUMENT_BINDING_INVALID: {
    status: 422,
    message: 'Файл не соответствует сделке, версии или её статусу',
  },
  DOCUMENT_FILES_REQUIRED: {
    status: 422,
    message: 'Прикрепите редакцию договора и приложение с объёмами',
  },
  CONTRACT_SIGNING_INCOMPLETE: {
    status: 422,
    message:
      'Нужны согласованная редакция, приложение, подписанный файл и сроки проекта',
  },
  CONTRACT_TEMPLATE_INVALID: {
    status: 422,
    message: 'Выберите действующую версию шаблона',
  },
  DOCUMENT_RETURN_NOT_APPROVED: {
    status: 422,
    message: 'Возврат с согласования договора на 1.7 не утверждён',
  },
  CONTRACT_COMMERCIAL_MISMATCH: {
    status: 422,
    message:
      'Цена или состав договора расходятся с подтверждённым КП. Сначала согласуйте коммерческие изменения',
  },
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
