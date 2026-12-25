import type { BusinessDate } from '../../../../platform/time/business-date';
import type { EmployeeHome, SalaryHome } from './types';

export interface Membership {
  readonly directionId: string;
  /** Зарплату считает AdWave (ТЗ 2.2): общих поправок в его ведомости нет. */
  readonly adwavePay: boolean;
}
/** Запись карточки: с какого месяца оклад учитывает направление. */
export interface SalaryDirectionChoice {
  readonly directionId: string;
  readonly effectiveMonth: BusinessDate;
  readonly versionNo: number;
}

/** Действующая запись: последняя начатая, при равном начале — внесённая позже. */
export const choiceFor = <T extends SalaryDirectionChoice>(
  choices: readonly T[],
  month: BusinessDate,
): T | null =>
  choices
    .filter(({ effectiveMonth }) => effectiveMonth <= month)
    .reduce<T | null>(
      (best, own) =>
        !best ||
        own.effectiveMonth > best.effectiveMonth ||
        (own.effectiveMonth === best.effectiveMonth &&
          own.versionNo > best.versionNo)
          ? own
          : best,
      null,
    );

/**
 * В чьей ведомости оклад и общие поправки сотрудника (ADR-37 п. 3). Обычные условия оплаты
 * относятся только к Production, поэтому AdWave в выборе не участвует. Ответ одинаков, из
 * какого бы направления ни спрашивали, и порядок утверждения ведомостей на него не влияет.
 * Выбор действует, пока сотрудник состоит в этом направлении.
 */
export function employeeHome(
  directionId: string,
  month: BusinessDate,
  memberships: readonly Membership[],
  choices: readonly SalaryDirectionChoice[],
): EmployeeHome {
  const seenFrom = (own: Membership | undefined): SalaryHome =>
    !own || own.directionId === directionId
      ? { kind: 'HERE' }
      : { kind: 'ELSEWHERE', directionId: own.directionId };
  const payers = memberships.filter((own) => !own.adwavePay);
  // Прежние строки сотрудника, который остался только в AdWave: общие поправки — здесь
  if (payers.length === 0)
    return { salary: seenFrom(memberships[0]), general: { kind: 'HERE' } };
  const choice = choiceFor(choices, month);
  const home =
    payers.length === 1
      ? payers[0]
      : payers.find((own) => own.directionId === choice?.directionId);
  const place: SalaryHome = home ? seenFrom(home) : { kind: 'UNDECIDED' };
  return { salary: place, general: place };
}
