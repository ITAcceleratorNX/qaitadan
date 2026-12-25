import type { AssignmentPayrollResponse } from '../../../shared/api/schema';
import { paymentTermsLink } from '../../compensation/useTermFilter';
import { projectLink } from '../period';
import type { TeamRow } from '../teamApi';

export type Gap = NonNullable<AssignmentPayrollResponse['gaps']>[number];

/** Где исправляют: в условиях сотрудника, в этом назначении, в объёмах или в задачах. */
type Source = 'employee' | 'rate' | 'percent' | 'scope' | 'tasks';

/** Остальные причины возникают только в расчёте месяца: у участия их не бывает. */
const SOURCE: Partial<Record<Gap, Source>> = {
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
    SOURCE[gap] === 'employee' && row.paymentTerm?.individual
      ? 'rate'
      : SOURCE[gap];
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
