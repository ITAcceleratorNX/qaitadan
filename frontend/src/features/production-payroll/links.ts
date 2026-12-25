const monthOf = (page: string) => (directionId: string, month: string) =>
  `/finance/${page}?${new URLSearchParams({ month, direction: directionId }).toString()}`;

/** Тот же месяц и направление на соседнем экране: расчёт и ведомость открывают друг друга. */
export const payrollLink = monthOf('production-payroll');
export const statementLink = monthOf('production-statements');
