/** Пункт «Стратсессия» проекта (ADR-27 D8). */
export type StrategySessionStatus = 'REQUIRED' | 'SCHEDULED' | 'HELD';
export interface StrategySessionRecord {
  readonly projectId: string;
  readonly status: StrategySessionStatus;
  readonly ownerUserId: string;
  readonly eventId: string | null;
  readonly heldAt: Date | null;
  readonly heldById: string | null;
  readonly version: number;
}
