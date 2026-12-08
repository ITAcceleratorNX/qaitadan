export const EMPLOYEE_ERRORS = {
  EMPLOYEE_HAS_ASSIGNMENTS: {
    status: 409,
    message:
      'У сотрудника есть открытые назначения. Перед архивированием передайте или закройте их',
  },
  EMPLOYEE_PROJECT_QUALIFICATION_REQUIRED: {
    status: 422,
    message:
      'Для проектного исполнителя укажите хотя бы одно направление и специализацию',
  },
  EMPLOYEE_SPECIALIZATION_DIRECTION_INVALID: {
    status: 422,
    message:
      'Специализация не подходит направлениям сотрудника или его открытым назначениям',
  },
  EMPLOYEE_SPECIALIZATION_DUPLICATE: {
    status: 422,
    message: 'Одна и та же специализация сотрудника указана несколько раз',
  },
} as const;
