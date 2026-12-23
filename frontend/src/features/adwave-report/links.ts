/** Ссылка на «Проект → Финансы» того же договорного периода. */
export const financeLink = (row: {
  projectId: string;
  projectPeriodId: string;
}) =>
  `/projects/list/${row.projectId}?tab=finance&period=${row.projectPeriodId}`;

/** Ведомость расчётного месяца. */
export const statementLink = (month: string) =>
  `/finance/adwave-payroll?month=${month}&tab=statements`;
