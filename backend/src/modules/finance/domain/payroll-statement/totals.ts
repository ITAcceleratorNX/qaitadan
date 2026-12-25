import { MoneyDecimal } from '../../../../platform/money/money';
import type { StatementLine } from './types';

export interface GroupTotals {
  readonly recipientCount: number;
  /** Начисления месяца без входящего остатка. */
  readonly accrued: string;
  readonly incoming: string;
  /** К выплате: начисления и входящий остаток. */
  readonly payable: string;
  /** Будущий остаток: в выплату этого месяца не входит. */
  readonly future: string;
}
/** Итоги всей версии: их не меняют фильтры списка. */
export interface StatementTotals {
  readonly employees: GroupTotals;
  readonly partners: GroupTotals;
  /** Строки, которые не дают утвердить ведомость. */
  readonly issueCount: number;
  /** Из них — без направления для оклада: исправляется в карточке сотрудника. */
  readonly undecidedCount: number;
  readonly awaitingCount: number;
  /** Оклады и поправки, которые учитывает другое направление. */
  readonly separateCount: number;
}

/** Эти разделы входят в выплату. */
export const isPayable = ({ section }: Pick<StatementLine, 'section'>) =>
  section === 'CURRENT' || section === 'INCOMING';

export const isUndecided = ({ section }: Pick<StatementLine, 'section'>) =>
  section === 'UNDECIDED';
/** Не хватает данных для суммы, которую платит эта ведомость. */
export const hasGaps = (line: Pick<StatementLine, 'section' | 'state'>) =>
  isPayable(line) && line.state === 'NEEDS_CLARIFICATION';

export function statementTotals(
  lines: readonly StatementLine[],
): StatementTotals {
  return {
    employees: groupTotals(lines.filter(({ isPartner }) => !isPartner)),
    partners: groupTotals(lines.filter(({ isPartner }) => isPartner)),
    issueCount: lines.filter((line) => hasGaps(line) || isUndecided(line))
      .length,
    undecidedCount: lines.filter(isUndecided).length,
    awaitingCount: lines.filter(({ state }) => state === 'AWAITING_EVENT')
      .length,
    separateCount: lines.filter(({ section }) => section === 'SEPARATE').length,
  };
}

function groupTotals(lines: readonly StatementLine[]): GroupTotals {
  const sum = (section: StatementLine['section']) =>
    lines
      .filter((line) => line.section === section)
      .reduce(
        (total, { amount }) => total.plus(amount ?? 0),
        new MoneyDecimal(0),
      );
  const accrued = sum('CURRENT');
  const incoming = sum('INCOMING');
  return {
    recipientCount: new Set(lines.map(({ employeeId }) => employeeId)).size,
    accrued: accrued.toFixed(2),
    incoming: incoming.toFixed(2),
    payable: accrued.plus(incoming).toFixed(2),
    future: sum('FUTURE').toFixed(2),
  };
}
