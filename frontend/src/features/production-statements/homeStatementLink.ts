import { statementLink } from '../production-payroll/links';

/** Ведомость направления, которое платит оклад: у AdWave свой экран. */
export const homeStatementLink = (
  { id, adwavePay }: { id: string; adwavePay: boolean },
  month: string,
) =>
  adwavePay
    ? `/finance/adwave-payroll?${new URLSearchParams({ tab: 'statements', month }).toString()}`
    : statementLink(id, month);
