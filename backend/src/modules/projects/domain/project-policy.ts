import { DomainError } from '../../../platform/errors/domain-error';
import {
  addDays,
  addMonths,
  daysBetween,
  isBusinessDate,
} from '../../../platform/time/business-date';

export type ProjectStatus =
  'LAUNCH' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'TERMINATED';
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
  LAUNCH: ['ACTIVE', 'ON_HOLD', 'TERMINATED'],
  ACTIVE: ['ON_HOLD', 'COMPLETED', 'TERMINATED'],
  ON_HOLD: ['ACTIVE', 'COMPLETED', 'TERMINATED'],
  COMPLETED: [],
  TERMINATED: [],
};
export function assertStatusChange(
  before: ProjectStatus,
  after: ProjectStatus,
) {
  if (!TRANSITIONS[before].includes(after))
    throw new DomainError('PROJECT_STATUS_INVALID');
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
