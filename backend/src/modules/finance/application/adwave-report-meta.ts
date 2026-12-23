import { createHash } from 'node:crypto';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import type { RefreshState } from './adwave-payroll-refresh-query';

/**
 * CURRENT — по последним данным; UPDATING — идёт перерасчёт, показана прежняя успешная
 * версия; OUTDATED — обновить не удалось; NO_DATA — расчётов ещё не было (ТЗ 2.7 §5).
 */
export const REPORT_STATES = [
  'CURRENT',
  'UPDATING',
  'OUTDATED',
  'NO_DATA',
] as const;
export type ReportState = (typeof REPORT_STATES)[number];

export function reportState(states: readonly RefreshState[]): ReportState {
  if (states.some((s) => s === 'FAILED' || s === 'STALE')) return 'OUTDATED';
  if (states.includes('UPDATING')) return 'UPDATING';
  return states.length > 0 && states.every((s) => s === 'NOT_CALCULATED')
    ? 'NO_DATA'
    : 'CURRENT';
}

/**
 * Версия отчёта — отпечаток отбора, области доступа и всех показанных данных вместе с
 * версиями расчёта, профиля, плана и ведомости. Хранить её не нужно: при следующем запросе
 * отчёт считается заново, и другой отпечаток означает, что данные изменились.
 */
export function reportVersion(access: AccessContext, content: unknown) {
  return createHash('sha256')
    .update(JSON.stringify([access.userId, content]))
    .digest('hex')
    .slice(0, 32);
}

export function assertVersion(expected: string, actual: string) {
  if (expected !== actual)
    throw new DomainError('ADWAVE_REPORT_CHANGED', { currentVersion: actual });
}

export const canExport = (access: AccessContext, directionId: string) =>
  access.allows(P.ACCRUAL_EXPORT, directionId, {});

/** Право на отчёт проверяется отдельно от права на данные и на выгрузку (§6). */
export function assertReport(
  access: AccessContext,
  directionId: string,
  exporting = false,
) {
  if (
    !access.allows(P.ANALYTICS_READ, directionId, {}) ||
    (exporting && !canExport(access, directionId))
  )
    throw new DomainError('FORBIDDEN');
}

export function assertExportable(state: ReportState) {
  if (state === 'UPDATING' || state === 'OUTDATED')
    throw new DomainError('ADWAVE_REPORT_OUTDATED');
}
