import type { AccessContext } from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import type { ReportDirection } from '../../domain/consolidated-report';
import {
  assertExportable,
  reportVersion,
  type ReportState,
} from '../adwave-report-meta';
import { canExportAll } from './report-directions';

export type SourceStatus = 'OK' | 'UNAVAILABLE';
interface SourceHead {
  readonly version: string;
  readonly state: ReportState;
  readonly updatedAt: string | null;
}
export interface ReportSource<H extends SourceHead> {
  readonly direction: ReportDirection;
  /** null — источник не ответил */
  readonly head: H | null;
}

/** Худшее из состояний: по одному устаревшему направлению устарел и общий итог. */
export function combinedState(states: readonly ReportState[]): ReportState {
  if (states.includes('OUTDATED')) return 'OUTDATED';
  if (states.includes('UPDATING')) return 'UPDATING';
  return states.length > 0 && states.every((s) => s === 'NO_DATA')
    ? 'NO_DATA'
    : 'CURRENT';
}

/**
 * Общая часть двух вкладок: единая версия по фильтрам, правам и версиям источников, их
 * состояние и право на выгрузку (ТЗ 4.1 §6).
 */
export function consolidatedHead(
  access: AccessContext,
  sources: readonly ReportSource<SourceHead>[],
  content: object,
) {
  const heads = sources.flatMap((s) => s.head ?? []);
  const unavailable = heads.length < sources.length;
  return {
    version: reportVersion(access, {
      ...content,
      sources: sources.map(({ direction, head }) => [
        direction,
        head?.version ?? null,
        head?.state ?? null,
      ]),
    }),
    currency: 'KZT' as const,
    state: combinedState(heads.map((h) => h.state)),
    // Самый давний из рассчитанных: про нерассчитанный источник говорит его собственная строка
    updatedAt:
      heads
        .flatMap((h) => h.updatedAt ?? [])
        .sort()
        .at(0) ?? null,
    unavailable,
    canExport:
      !unavailable &&
      canExportAll(
        access,
        sources.map((s) => s.direction),
      ),
  };
}

export const sourceView = ({ direction, head }: ReportSource<SourceHead>) => ({
  ...direction,
  status: head ? 'OK' : 'UNAVAILABLE',
  state: head?.state ?? null,
  updatedAt: head?.updatedAt ?? null,
  version: head?.version ?? null,
});

/** Полный файл выдаётся только целиком: все источники ответили и данные свежие. */
export function assertComplete(head: {
  readonly unavailable: boolean;
  readonly state: ReportState;
}) {
  if (head.unavailable)
    throw new DomainError('FINANCE_REPORT_SOURCE_UNAVAILABLE');
  assertExportable(head.state);
}
