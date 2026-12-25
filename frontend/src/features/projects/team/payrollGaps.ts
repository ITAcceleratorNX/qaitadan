import type { AssignmentPayrollResponse } from '../../../shared/api/schema';
import { paymentTermsLink } from '../../compensation/useTermFilter';
import { projectLink } from '../period';
import type { TeamRow } from '../teamApi';

export type Gap = NonNullable<AssignmentPayrollResponse['gaps']>[number];

/** Где исправляют причину: в карточке сотрудника, назначении, проекте или в самом расчёте. */
export type GapSource =
  | 'employee'
  | 'rate'
  | 'percent'
  | 'scope'
  | 'tasks'
  | 'project'
  | 'calendar'
  | 'salary'
  | 'commission';

/** Одна карта для команды проекта и расчёта месяца (ADR-36): причины у них общие. */
export const GAP_SOURCE: Partial<Record<Gap, GapSource>> = {
  RATE_NOT_AGREED: 'employee',
  TERM_NOT_SELECTED: 'rate',
  TERM_AMBIGUOUS: 'rate',
  RATE_BASIS_NOT_SET: 'employee',
  PAY_PERCENT_SOURCE_NOT_SET: 'percent',
  PAY_PERCENT_NOT_SET: 'percent',
  PLAN_IS_ZERO: 'scope',
  PERCENT_UNITS_DIFFER: 'percent',
  OVER_LIMIT_RULE_NOT_SET: 'employee',
  UNIT_MISMATCH: 'employee',
  TIER_MISSING: 'employee',
  RATE_CONFLICT: 'employee',
  DURATION_MISSING: 'tasks',
  COMMISSION_BASE_NOT_SET: 'employee',
  COMMISSION_EVENT_NOT_SET: 'employee',
  COMMISSION_PROLONGATION_NOT_SET: 'employee',
  // Дальше — причины расчёта месяца: у участия в команде их не бывает
  TERMS_CHANGED_IN_MONTH: 'employee',
  SALARY_END_NOT_SET: 'employee',
  START_DATE_MISSING: 'project',
  NO_WORKING_DAYS: 'project',
  CALENDAR_NOT_CONFIRMED: 'calendar',
  SALARY_PARTIAL_MONTH: 'salary',
  COMMISSION_BASE_NOT_CONFIRMED: 'commission',
};

/** Что доступно читателю: причина ведёт только туда, куда он может попасть. */
export type GapAccess = {
  canRate: boolean;
  canPercent: boolean;
  can: (permission: 'task.read' | 'project.scope.read') => boolean;
};

/** Что открыть, чтобы убрать причину: диалог назначения или раздел по ссылке. */
export type GapFix =
  { dialog: 'rate' | 'percent' } | { to: string } | undefined;

export function gapFix(
  gap: Gap,
  row: TeamRow,
  directionId: string,
  { canRate, canPercent, can }: GapAccess,
): GapFix {
  // Индивидуальную ставку меняют в самом назначении: в карточке сотрудника её нет
  const source =
    GAP_SOURCE[gap] === 'employee' && row.paymentTerm?.individual
      ? 'rate'
      : GAP_SOURCE[gap];
  const projectId = row.projectId ?? '';
  const periodId = row.payroll?.periodId;
  switch (source) {
    case 'employee':
      return { to: paymentTermsLink(row.employeeId, directionId) };
    case 'rate':
      // У закрытого участия условия уже не меняют
      return canRate && row.endReason === null ? { dialog: 'rate' } : undefined;
    case 'percent':
      return canPercent ? { dialog: 'percent' } : undefined;
    case 'scope':
      return can('project.scope.read')
        ? { to: projectLink(projectId, 'scope', periodId) }
        : undefined;
    case 'tasks':
      return can('task.read')
        ? { to: projectLink(projectId, 'tasks', periodId) }
        : undefined;
    default:
      return undefined;
  }
}
