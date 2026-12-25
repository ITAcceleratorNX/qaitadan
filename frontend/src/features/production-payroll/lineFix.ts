import { subtract } from '../../shared/lib/decimal';
import type { Permission } from '../auth/AuthContext';
import { paymentTermsLink } from '../compensation/useTermFilter';
import { projectLink } from '../projects/period';
import {
  GAP_SOURCE,
  type Gap,
  type GapSource,
} from '../projects/team/payrollGaps';
import type { BasisLine, Line } from './api';

/** Название места, где исправляют причину: его видно и тем, кому оно закрыто. */
export const PLACE: Record<GapSource, string> = {
  employee: 'условия оплаты сотрудника',
  rate: 'команда проекта',
  percent: 'команда проекта',
  scope: 'объёмы проекта',
  tasks: 'принятая работа',
  project: 'карточка проекта',
  calendar: 'производственный календарь',
  salary: 'оклад за неполный месяц',
  commission: 'оплата клиента и база комиссии',
};

export type LineDialog = 'salary' | 'commission' | 'adjust' | 'cancel';
export type LineFix = { to: string } | { dialog: LineDialog } | undefined;
export type FixAccess = {
  directionId: string;
  canCalculate: boolean;
  can: (permission: Permission) => boolean;
};

/**
 * Куда ведёт причина: раздел по ссылке или диалог на этом же экране. undefined — у читателя
 * нет туда доступа, и вместо ссылки стоит только название места.
 */
export function lineFix(
  gap: Gap,
  { links, period }: Pick<BasisLine, 'links' | 'period'>,
  { directionId, canCalculate, can }: FixAccess,
): LineFix {
  const project = (tab: string): LineFix =>
    links.projectId
      ? { to: projectLink(links.projectId, tab, period?.id) }
      : undefined;
  switch (GAP_SOURCE[gap]) {
    case 'employee':
      return links.termsEmployeeId
        ? { to: paymentTermsLink(links.termsEmployeeId, directionId) }
        : undefined;
    case 'rate':
    case 'percent':
      return project('team');
    case 'scope':
      return can('project.scope.read') ? project('scope') : undefined;
    case 'tasks':
      return links.taskId ? { to: `/tasks/${links.taskId}` } : undefined;
    case 'project':
      return project('main');
    case 'calendar':
      return can('finance.calendar.read')
        ? { to: '/finance/calendar' }
        : undefined;
    case 'salary':
      return canCalculate ? { dialog: 'salary' } : undefined;
    case 'commission':
      return canCalculate && period ? { dialog: 'commission' } : undefined;
    default:
      return undefined;
  }
}

/** Сколько не хватает до нового расчёта: готовая сумма поправки к утверждённой строке. */
export const missingAmount = ({
  diverges,
  amount,
  calculatedAmount,
}: Pick<Line, 'diverges' | 'amount' | 'calculatedAmount'>): string | null =>
  diverges && amount !== null && calculatedAmount !== null
    ? subtract(calculatedAmount, amount)
    : null;
