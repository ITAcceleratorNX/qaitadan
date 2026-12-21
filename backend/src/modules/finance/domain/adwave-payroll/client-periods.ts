import type { BusinessDate } from '../../../../platform/time/business-date';

/** Период клиента для нумерации: цепочка ведётся по ID клиента, а не по названию проекта. */
export interface ClientPeriod {
  readonly periodId: string;
  readonly clientId: string;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  /** Предыдущий период того же проекта */
  readonly previousPeriodId: string | null;
  /** Номер, подтверждённый вручную (история до CRM, неоднозначная связь) */
  readonly confirmedNo: number | null;
}

/**
 * Номер периода клиента (ТЗ 2.2 §3, «Стаж клиента»): подтверждённый номер; иначе
 * предыдущий период того же проекта + 1; иначе единственный более ранний период клиента
 * без пересечений + 1; у клиента без ранних периодов — 1. Параллельные проекты, разрыв в
 * нумерации или несколько возможных предшественников — null: связь подтверждают вручную.
 * Количество строк к номеру не прибавляется.
 */
export function clientPeriodNumbers(
  periods: readonly ClientPeriod[],
): Map<string, number | null> {
  const byId = new Map(periods.map((p) => [p.periodId, p]));
  const result = new Map<string, number | null>();
  const resolving = new Set<string>();

  const numberOf = (period: ClientPeriod): number | null => {
    if (result.has(period.periodId)) return result.get(period.periodId) ?? null;
    if (resolving.has(period.periodId)) return null;
    resolving.add(period.periodId);
    const value = resolve(period);
    resolving.delete(period.periodId);
    result.set(period.periodId, value);
    return value;
  };

  const resolve = (period: ClientPeriod): number | null => {
    if (period.confirmedNo != null) return period.confirmedNo;
    const sameClient = periods.filter(
      (p) => p.clientId === period.clientId && p.periodId !== period.periodId,
    );
    const parallel = sameClient.some(
      (p) => p.startsOn <= period.endsOn && p.endsOn >= period.startsOn,
    );
    if (parallel) return null;
    const previous = period.previousPeriodId
      ? byId.get(period.previousPeriodId)
      : undefined;
    if (previous) {
      const no = numberOf(previous);
      return no == null ? null : no + 1;
    }
    const earlier = sameClient.filter((p) => p.endsOn < period.startsOn);
    if (earlier.length === 0) return 1;
    const latest = earlier.reduce((a, b) => (a.endsOn > b.endsOn ? a : b));
    const competing = earlier.filter((p) => p.endsOn === latest.endsOn);
    if (competing.length > 1) return null;
    const no = numberOf(latest);
    return no == null ? null : no + 1;
  };

  for (const period of periods) numberOf(period);
  return result;
}
