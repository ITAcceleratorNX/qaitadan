import { DomainError } from '../../../platform/errors/domain-error';
import {
  addDays,
  addMonths,
  daysBetween,
  isBusinessDate,
} from '../../../platform/time/business-date';

export type ProjectStatus =
  | 'TEAM_FORMING'
  | 'PREPARATION'
  | 'ACTIVE'
  | 'ON_HOLD'
  | 'COMPLETED'
  | 'TERMINATED';
/** Факты проекта, от которых зависят переходы жизненного цикла (ADR-27, D2). */
export interface LifecycleFacts {
  /** Правило направления, а не его код */
  readonly requiresStrategySession: boolean;
  readonly hasResponsible: boolean;
  readonly teamConfirmed: boolean;
  readonly strategySessionHeld: boolean;
}
export type AssignmentEnd = 'COMPLETED' | 'REPLACED' | 'REMOVED' | 'CONVERTED';
export interface PeriodDates {
  readonly startsOn: string;
  readonly endsOn: string;
}
export function assertOpenProject(status: ProjectStatus) {
  if (status === 'COMPLETED' || status === 'TERMINATED')
    throw new DomainError('PROJECT_CLOSED');
}
export function assertProjectSource(
  deal: { status: string; directionId: string | null },
  contract: {
    kind: string;
    status: string;
    currentVersionId: string | null;
  } | null,
) {
  if (
    deal.status !== 'WON' ||
    !deal.directionId ||
    !contract ||
    contract.kind !== 'CONTRACT' ||
    contract.status !== 'SIGNED' ||
    !contract.currentVersionId
  )
    throw new DomainError('PROJECT_SIGNED_CONTRACT_REQUIRED');
}
export function assertPeriodDates(dates: PeriodDates) {
  if (
    !isBusinessDate(dates.startsOn) ||
    !isBusinessDate(dates.endsOn) ||
    dates.endsOn < dates.startsOn
  )
    throw new DomainError('PROJECT_PERIOD_INVALID');
}
export function periodDates(
  start: string,
  source: {
    periodLength: number | null;
    periodUnit: 'MONTH' | 'DAY' | null;
    endsOn?: string | null;
    startsOn?: string | null;
  },
): PeriodDates {
  const end =
    source.periodLength && source.periodUnit
      ? addDays(
          source.periodUnit === 'DAY'
            ? addDays(start, source.periodLength)
            : addMonths(start, source.periodLength),
          -1,
        )
      : source.startsOn && source.endsOn
        ? addDays(start, daysBetween(source.startsOn, source.endsOn))
        : source.endsOn;
  if (!end) throw new DomainError('PROJECT_PERIOD_REQUIRED');
  const dates = { startsOn: start, endsOn: end };
  assertPeriodDates(dates);
  return dates;
}
export function periodStatus(
  dates: PeriodDates,
  today: string,
): 'PLANNED' | 'ACTIVE' | 'COMPLETED' {
  return today < dates.startsOn
    ? 'PLANNED'
    : today > dates.endsOn
      ? 'COMPLETED'
      : 'ACTIVE';
}
const TRANSITIONS: Readonly<Record<ProjectStatus, readonly ProjectStatus[]>> = {
  TEAM_FORMING: ['PREPARATION', 'ACTIVE', 'ON_HOLD', 'TERMINATED'],
  PREPARATION: ['ACTIVE', 'ON_HOLD', 'TERMINATED'],
  ACTIVE: ['ON_HOLD', 'COMPLETED', 'TERMINATED'],
  ON_HOLD: ['PREPARATION', 'ACTIVE', 'COMPLETED', 'TERMINATED'],
  COMPLETED: [],
  TERMINATED: [],
};
/**
 * Подготовка — только у направлений со стратсессией. Операционная работа начинается после
 * ответственного и утверждённого состава, а при стратсессии — после её проведения.
 * Закрытие по календарной дате не предусмотрено: COMPLETED ставят вручную.
 */
export function assertStatusChange(
  before: ProjectStatus,
  after: ProjectStatus,
  facts: LifecycleFacts,
) {
  if (!TRANSITIONS[before].includes(after))
    throw new DomainError('PROJECT_STATUS_INVALID');
  if (after === 'PREPARATION') {
    if (!facts.requiresStrategySession)
      throw new DomainError('PROJECT_STATUS_INVALID');
    assertTeamReady(facts);
  }
  if (after === 'ACTIVE') {
    assertTeamReady(facts);
    if (facts.requiresStrategySession && !facts.strategySessionHeld)
      throw new DomainError('PROJECT_STRATEGY_SESSION_REQUIRED');
  }
}
function assertTeamReady(facts: LifecycleFacts) {
  if (!facts.hasResponsible)
    throw new DomainError('PROJECT_RESPONSIBLE_REQUIRED');
  if (!facts.teamConfirmed) throw new DomainError('PROJECT_TEAM_NOT_CONFIRMED');
}
/** Формирование команды само переходит в подготовку, как только выполнено последнее условие. */
export function automaticStatus(
  status: ProjectStatus,
  facts: LifecycleFacts,
): ProjectStatus | null {
  return status === 'TEAM_FORMING' &&
    facts.requiresStrategySession &&
    facts.hasResponsible &&
    facts.teamConfirmed
    ? 'PREPARATION'
    : null;
}
export function assertAssignmentPeriod(start: string, end: string | null) {
  if (end !== null && end < start)
    throw new DomainError('ASSIGNMENT_PERIOD_INVALID');
}
export function assertAssignmentOpen(reason: AssignmentEnd | null) {
  if (reason) throw new DomainError('ASSIGNMENT_CLOSED');
}
export function assertTeamLeadTarget(
  rules: { teamAssignmentMode: string },
  handedOverAt: Date | null,
  role: string,
  isOwnTeam: boolean,
) {
  if (
    rules.teamAssignmentMode !== 'TEAM_LEADS' ||
    !handedOverAt ||
    role !== 'TARGETOLOGIST' ||
    !isOwnTeam
  )
    throw new DomainError('PROJECT_DISTRIBUTION_FORBIDDEN');
}
export function assertProlongation(result: string, reasonId?: string | null) {
  if (result === 'NOT_EXTENDED' && !reasonId)
    throw new DomainError('PROLONGATION_REASON_REQUIRED');
}

export function prolongationDate(endsOn: string, leadDays: number): string {
  try {
    const date = addDays(endsOn, -leadDays);
    if (!isBusinessDate(date))
      throw new RangeError('Date outside business calendar');
    return date;
  } catch {
    throw new DomainError('PROJECT_PERIOD_INVALID');
  }
}
