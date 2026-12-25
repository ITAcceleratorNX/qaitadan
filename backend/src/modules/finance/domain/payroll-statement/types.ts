import type { BusinessDate } from '../../../../platform/time/business-date';
import type { EnumCode } from '../../../directory';
import type { RunLine } from '../production-payroll';

export type StatementStatus = EnumCode<'payrollStatementStatus'>;
export type StatementSection = EnumCode<'payrollStatementSection'>;

/** Строка расчёта, из которой собирается ведомость. */
export type StatementSource = Pick<
  RunLine,
  | 'key'
  | 'kind'
  | 'state'
  | 'employeeId'
  | 'projectId'
  | 'projectPeriodId'
  | 'assignmentId'
  | 'paymentTermId'
  | 'accrualId'
  | 'amount'
  | 'gaps'
  | 'details'
>;

/** Строка ведомости: то же основание, раздел и месяц, за который начислено. */
export interface StatementLine extends StatementSource {
  readonly section: StatementSection;
  /** Внешний исполнитель: его сумма не входит в итог сотрудников. */
  readonly isPartner: boolean;
  /** Направление, которое учитывает оклад, — у раздела SEPARATE. */
  readonly salaryDirectionId: string | null;
  readonly workMonth: BusinessDate;
}

/** Где учитывается общий оклад сотрудника. */
export type SalaryHome =
  | { readonly kind: 'HERE' }
  | { readonly kind: 'ELSEWHERE'; readonly directionId: string }
  | { readonly kind: 'UNDECIDED' };

/** Куда относятся строки сотрудника без проекта. */
export interface EmployeeHome {
  /** Оклад и поправки к нему. */
  readonly salary: SalaryHome;
  /** Общие поправки: у AdWave своя ведомость, она их не считает. */
  readonly general: SalaryHome;
}
