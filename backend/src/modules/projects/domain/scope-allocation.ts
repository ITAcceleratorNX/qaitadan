import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import { addDays } from '../../../platform/time/business-date';
export interface Allocation {
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly volume: string | null;
  /** Принято по этому назначению: остаётся за исполнителем и после его ухода. */
  readonly accepted?: string;
}
interface Period {
  readonly startsOn: string;
  readonly endsOn: string;
}
/**
 * Максимум одновременно распределённого объёма в периоде, включая будущие назначения.
 * Замена не удваивает объём: прежнее назначение закрывается в день начала нового. Принятое
 * прежним исполнителем остаётся занятым, новому доступен только остаток (ТЗ Production 3.1 §4).
 */
export function peakAllocation(
  period: Period,
  allocations: readonly Allocation[],
): InstanceType<typeof MoneyDecimal> {
  const events = new Map<string, InstanceType<typeof MoneyDecimal>>();
  const occupy = (from: string, until: string, volume: string) => {
    if (from >= until) return;
    const amount = new MoneyDecimal(volume);
    events.set(from, (events.get(from) ?? new MoneyDecimal(0)).add(amount));
    events.set(until, (events.get(until) ?? new MoneyDecimal(0)).sub(amount));
  };
  const until = addDays(period.endsOn, 1);
  for (const row of allocations) {
    const start = later(row.validFrom, period.startsOn);
    const end = row.validTo && row.validTo < until ? row.validTo : until;
    if (row.volume !== null) occupy(start, end, row.volume);
    occupy(later(end, period.startsOn), until, row.accepted ?? '0');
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
const later = (a: string, b: string) => (a > b ? a : b);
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
