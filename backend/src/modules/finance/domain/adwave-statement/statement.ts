import { DomainError } from '../../../../platform/errors/domain-error';

/**
 * Ведомость AdWave за месяц (ТЗ 2.3–2.4 §2): расчёт показывает готовность сумм, ведомость —
 * решение за месяц. Черновик → на проверке → утверждена → закрыта; с проверки — возврат
 * в черновик с комментарием.
 */
export const STATEMENT_STATUSES = [
  'DRAFT',
  'ON_REVIEW',
  'APPROVED',
  'CLOSED',
] as const;
export type StatementStatus = (typeof STATEMENT_STATUSES)[number];

export type StatementTransition = 'SUBMIT' | 'RETURN' | 'APPROVE' | 'CLOSE';
export type StatementAction = 'FORM' | StatementTransition | 'EXPORT';

const TRANSITIONS: Record<
  StatementTransition,
  { from: StatementStatus; to: StatementStatus }
> = {
  SUBMIT: { from: 'DRAFT', to: 'ON_REVIEW' },
  RETURN: { from: 'ON_REVIEW', to: 'DRAFT' },
  APPROVE: { from: 'ON_REVIEW', to: 'APPROVED' },
  CLOSE: { from: 'APPROVED', to: 'CLOSED' },
};

/** Новый статус после перехода; переход из другого статуса — ошибка без записи. */
export function nextStatus(
  action: StatementTransition,
  status: StatementStatus,
): StatementStatus {
  const rule = TRANSITIONS[action];
  if (rule.from !== status)
    throw new DomainError('ADWAVE_STATEMENT_TRANSITION', {
      action,
      status,
    });
  return rule.to;
}

/** Утверждённую и закрытую ведомость не меняют ни расчёт, ни новая версия. */
export const isLocked = (status: StatementStatus) =>
  status === 'APPROVED' || status === 'CLOSED';

/**
 * Что мешает передать или утвердить ведомость. Проверяется вся ведомость, независимо от
 * фильтров экрана. Пропуски расчёта 2.2 добавляются к этим кодам отдельно.
 */
export type BlockerCode =
  'RUN_SUPERSEDED' | 'RUN_STALE' | 'RUN_INCOMPLETE' | 'TOTALS_MISMATCH';

export interface Readiness {
  /** Версия ведомости собрана из действующего запуска месяца */
  readonly runCurrent: boolean;
  /** После запуска изменились исходные данные («Нужен пересчёт») */
  readonly runStale: boolean;
  /** Пропусков расчёта («Требует уточнения») */
  readonly runIssues: number;
  /** Итоги версии совпадают с суммой точных строк */
  readonly totalsMatch: boolean;
}

export function blockers(readiness: Readiness): BlockerCode[] {
  const found: BlockerCode[] = [];
  if (!readiness.runCurrent) found.push('RUN_SUPERSEDED');
  if (readiness.runStale) found.push('RUN_STALE');
  if (readiness.runIssues > 0) found.push('RUN_INCOMPLETE');
  if (!readiness.totalsMatch) found.push('TOTALS_MISMATCH');
  return found;
}

export interface Abilities {
  readonly prepare: boolean;
  readonly approve: boolean;
  readonly close: boolean;
  readonly export: boolean;
  /** Видна вся ведомость: при доступе «свои» массовые действия запрещены */
  readonly fullAccess: boolean;
}

/**
 * Допустимые действия для экрана. Сервер всё равно проверяет переход, права и версию
 * при каждом запросе: список — подсказка интерфейсу, а не разрешение.
 */
export function allowedActions(
  status: StatementStatus | null,
  can: Abilities,
  blocked: boolean,
): StatementAction[] {
  if (!can.fullAccess) return [];
  const actions: StatementAction[] = [];
  if (can.prepare && (status === null || status === 'DRAFT'))
    actions.push('FORM');
  if (can.prepare && status === 'DRAFT' && !blocked) actions.push('SUBMIT');
  if (can.approve && status === 'ON_REVIEW') {
    actions.push('RETURN');
    if (!blocked) actions.push('APPROVE');
  }
  if (can.close && status === 'APPROVED') actions.push('CLOSE');
  if (can.export && status !== null) actions.push('EXPORT');
  return actions;
}

/** Имя файла выгрузки: AdWave_2026-11_v03_final.xlsx (до закрытия — draft). */
export function exportFileName(
  month: string,
  revision: number,
  status: StatementStatus,
) {
  const kind = status === 'CLOSED' ? 'final' : 'draft';
  return `AdWave_${month.slice(0, 7)}_v${String(revision).padStart(2, '0')}_${kind}.xlsx`;
}
