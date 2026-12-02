import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import { addDays } from '../../../platform/time/business-date';
export interface Allocation {
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly volume: string | null;
}
/** Считаем максимум одновременно распределённого объёма, включая будущие назначения. */
export function assertScopeAllocation(
  planned: string | null,
  workUnitId: string | null,
  period: { startsOn: string; endsOn: string },
  allocations: readonly Allocation[],
) {
  const events = new Map<string, InstanceType<typeof MoneyDecimal>>();
  for (const row of allocations) {
    if (row.volume === null) continue;
    const volume = new MoneyDecimal(row.volume);
    if (!workUnitId || planned === null || volume.lte(0))
      throw new DomainError('PROJECT_SCOPE_VOLUME_INVALID');
    const start =
      row.validFrom > period.startsOn ? row.validFrom : period.startsOn;
    const until = addDays(period.endsOn, 1);
    const end = row.validTo && row.validTo < until ? row.validTo : until;
    if (start >= end) continue;
    events.set(start, (events.get(start) ?? new MoneyDecimal(0)).add(volume));
    events.set(end, (events.get(end) ?? new MoneyDecimal(0)).sub(volume));
  }
  let running = new MoneyDecimal(0);
  for (const [, delta] of [...events.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    running = running.add(delta);
    if (planned !== null && running.gt(planned))
      throw new DomainError('PROJECT_SCOPE_VOLUME_INVALID');
  }
}
