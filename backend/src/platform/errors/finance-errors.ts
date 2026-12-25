export const FINANCE_ERRORS = {
  FINANCE_REPORT_CHANGED: {
    status: 409,
    message: 'Данные отчёта изменились. Обновите отчёт',
  },
  FINANCE_REPORT_OUTDATED: {
    status: 409,
    message:
      'Данные отчёта обновляются или устарели: выгрузка станет доступна после обновления',
  },
  FINANCE_REPORT_SOURCE_UNAVAILABLE: {
    status: 409,
    message:
      'Одно из направлений сейчас не отвечает: полный сводный файл не выдаётся. Повторите позже',
  },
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
  PRODUCTION_DIRECTION_UNAVAILABLE: {
    status: 422,
    message: 'Выберите действующее направление Production',
  },
  ADWAVE_DIRECTION_UNAVAILABLE: {
    status: 422,
    message: 'Направление со схемами оплаты AdWave не найдено или выключено',
  },
  ADWAVE_QUALITY_INVALID: {
    status: 422,
    message: 'Каждый критерий оценки — целое число от 0 до 3',
  },
  ADWAVE_QUALITY_NOT_ASSIGNED: {
    status: 422,
    message: 'Сотрудник не участвует в этом периоде проекта в указанной роли',
  },
  ADWAVE_ADJUSTMENT_INVALID: {
    status: 422,
    message:
      'Проверьте поправку: месяц, сумму (штраф — положительное число) и основание',
  },
  ADWAVE_PAYROLL_CONFLICT: {
    status: 409,
    message:
      'Расчёт этого месяца уже обновил другой пользователь. Обновите страницу и проверьте результат',
  },
  ADWAVE_PAYROLL_MONTH_LOCKED: {
    status: 409,
    message:
      'Месяц подтверждён или закрыт: расчёт доступен только для чтения. Изменение оформляется отдельной корректировкой',
  },
  ADWAVE_PAYROLL_KEY_REUSED: {
    status: 422,
    message: 'Ключ повтора уже использован для другого запроса',
  },
  ADWAVE_STATEMENT_TRANSITION: {
    status: 409,
    message:
      'Это действие недоступно в текущем статусе ведомости. Обновите страницу',
  },
  ADWAVE_STATEMENT_CONFLICT: {
    status: 409,
    message:
      'Ведомость уже изменил другой пользователь: версия устарела. Обновите страницу и проверьте изменения',
  },
  ADWAVE_STATEMENT_BLOCKED: {
    status: 409,
    message:
      'Ведомость нельзя передать или утвердить: есть замечания. Исправьте источник в расчёте, пересчитайте и сформируйте новую версию',
  },
  ADWAVE_STATEMENT_NO_RUN: {
    status: 409,
    message: 'Для месяца нет действующего расчёта. Сначала рассчитайте месяц',
  },
  ADWAVE_STATEMENT_LOCKED: {
    status: 409,
    message:
      'Ведомость утверждена или закрыта: новую версию сформировать нельзя. Исправление — поправкой в открытом месяце',
  },
  ADWAVE_STATEMENT_TARGET_LOCKED: {
    status: 409,
    message:
      'Месяц переноса уже утверждён или закрыт с другой суммой. Нужна поправка на разницу в открытом месяце со ссылкой на перенос',
  },
  ADWAVE_STATEMENT_REASON_REQUIRED: {
    status: 422,
    message: 'Укажите причину возврата на доработку',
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
  ACCRUAL_PERIOD_HAS_STATEMENT: {
    status: 409,
    message:
      'За этот месяц есть ведомость Production. Утвердите и закройте его в разделе «Зарплата → Production → Ведомости»',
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
