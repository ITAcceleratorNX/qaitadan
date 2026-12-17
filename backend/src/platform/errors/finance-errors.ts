export const FINANCE_ERRORS = {
  ADWAVE_SCHEME_INVALID: {
    status: 422,
    message: 'Проверьте указанное поле схемы AdWave',
  },
  ADWAVE_PERIOD_CONFLICT: {
    status: 409,
    message: 'Для этой роли уже есть версия с пересекающимся сроком',
  },
  ADWAVE_TERMS_INVALID: {
    status: 422,
    message: 'Проверьте указанное поле условий оплаты AdWave',
  },
  ADWAVE_TERMS_PERIOD_CONFLICT: {
    status: 409,
    message:
      'С этой даты у сотрудника уже есть условия для этой роли. Выберите другую дату начала',
  },
  ADWAVE_DIRECTION_UNAVAILABLE: {
    status: 422,
    message: 'Направление со схемами оплаты AdWave не найдено или выключено',
  },

  ACCRUAL_EXPORT_TOO_LARGE: {
    status: 422,
    message:
      'В выгрузку попадает больше 10 000 строк: сузьте фильтры, например по месяцу',
  },
  FINANCE_INPUT_INVALID: {
    status: 422,
    message: 'Проверьте суммы, плановую выручку и ставку налога',
  },
  PAYMENT_SCHEME_NOT_SUPPORTED: {
    status: 422,
    message: 'Схема оплаты пока не поддерживается',
  },
  FINANCIAL_RECORD_IMMUTABLE: {
    status: 409,
    message:
      'Зафиксированную финансовую запись нельзя изменить; оформите новую версию или корректировку',
  },
  ACCRUAL_BASIS_INVALID: {
    status: 422,
    message:
      'Основание начисления должно соответствовать сотруднику, проекту, периоду и валюте',
  },
  ACCRUAL_PERIOD_CLOSED: {
    status: 409,
    message:
      'Расчётный месяц подтверждён или закрыт: начисления в нём не меняются, исправление — корректировкой в открытом месяце',
  },
  ACCRUAL_PERIOD_STATUS_INVALID: {
    status: 409,
    message: 'Такой переход статуса расчётного месяца недоступен',
  },
  ACCRUAL_PERIOD_NOT_ENDED: {
    status: 409,
    message: 'Месяц ещё не закончился: подтвердить его можно со следующего дня',
  },
  ACCRUAL_STATUS_INVALID: {
    status: 409,
    message: 'Действие недоступно в текущем статусе начисления',
  },
  ACCRUAL_PERIOD_HAS_BLOCKERS: {
    status: 409,
    message:
      'В месяце есть черновики или строки «Требует уточнения»: подтвердите или уточните их',
  },
  ACCRUAL_BASIS_NOT_CONFIRMED: {
    status: 409,
    message: 'Сначала подтвердите основание проектной ставки',
  },
  ACCRUAL_NOT_APPROVED: {
    status: 409,
    message: 'Корректировать можно только подтверждённое начисление',
  },
  ACCRUAL_ADJUSTMENT_INVALID: {
    status: 422,
    message:
      'Корректировка относится к подтверждённому начислению, повторяет его основание, требует причину и не делает итог отрицательным',
  },
  CALENDAR_MONTH_CONFIRMED: {
    status: 409,
    message:
      'Месяц производственного календаря подтверждён или используется подтверждённым расчётом',
  },
  CALENDAR_DAY_INVALID: {
    status: 422,
    message:
      'Исключение календаря — праздник в будний день или рабочий выходной с названием',
  },
} as const;
