import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import { addDays } from '../../../platform/time/business-date';
export interface Allocation {
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly volume: string | null;
}
interface Period {
  readonly startsOn: string;
  readonly endsOn: string;
}
/**
 * Максимум одновременно распределённого объёма в периоде, включая будущие назначения.
 * Замена не удваивает объём: прежнее назначение закрывается в день начала нового.
 */
export function peakAllocation(
  period: Period,
  allocations: readonly Allocation[],
): InstanceType<typeof MoneyDecimal> {
  const events = new Map<string, InstanceType<typeof MoneyDecimal>>();
  for (const row of allocations) {
    if (row.volume === null) continue;
    const volume = new MoneyDecimal(row.volume);
    const start =
      row.validFrom > period.startsOn ? row.validFrom : period.startsOn;
    const until = addDays(period.endsOn, 1);
    const end = row.validTo && row.validTo < until ? row.validTo : until;
    if (start >= end) continue;
    events.set(start, (events.get(start) ?? new MoneyDecimal(0)).add(volume));
    events.set(end, (events.get(end) ?? new MoneyDecimal(0)).sub(volume));
  }
  let running = new MoneyDecimal(0);
  let peak = new MoneyDecimal(0);
  for (const [, delta] of [...events.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    running = running.add(delta);
    if (running.gt(peak)) peak = running;
  }
  return peak;
}
/** Распределённый и нераспределённый объём позиции (ТЗ проектов §5). */
export function scopeRemainder(
  planned: string | null,
  period: Period,
  allocations: readonly Allocation[],
) {
  const allocated = peakAllocation(period, allocations);
  return {
    allocatedVolume: allocated.toString(),
    unallocatedVolume:
      planned === null
        ? null
        : new MoneyDecimal(planned).sub(allocated).toString(),
  };
}
export function assertScopeAllocation(
  planned: string | null,
  workUnitId: string | null,
  period: Period,
  allocations: readonly Allocation[],
) {
  for (const row of allocations)
    if (
      row.volume !== null &&
      (!workUnitId || planned === null || new MoneyDecimal(row.volume).lte(0))
    )
      throw new DomainError('PROJECT_SCOPE_VOLUME_INVALID');
  if (planned !== null && peakAllocation(period, allocations).gt(planned))
    throw new DomainError('PROJECT_SCOPE_VOLUME_INVALID');
}
