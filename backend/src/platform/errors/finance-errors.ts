export const FINANCE_ERRORS = {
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
      'Зафиксированную финансовую запись нельзя изменить; оформите новую версию или сторно',
  },
  ACCRUAL_BASIS_INVALID: {
    status: 422,
    message:
      'Основание начисления должно соответствовать сотруднику, проекту, периоду и валюте',
  },
} as const;
