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
 * В чьей ведомости оклад сотрудника (ADR-37 п. 3). Ответ одинаков, из какого бы направления ни
 * спрашивали, поэтому порядок утверждения ведомостей на него не влияет. Выбор действует, пока
 * сотрудник состоит в этом направлении.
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
  if (memberships.length < 2) {
    const [own] = memberships;
    return { salary: seenFrom(own), general: seenFrom(notAdwave(own)) };
  }
  const choice = choiceFor(choices, month);
  const home = memberships.find(
    (own) => own.directionId === choice?.directionId,
  );
  if (!home)
    return { salary: { kind: 'UNDECIDED' }, general: { kind: 'UNDECIDED' } };
  // Несколько направлений Production рядом с AdWave: первое по ID, лишь бы одно и то же для всех
  const [first] = memberships
    .filter((own) => !own.adwavePay)
    .sort((a, b) => (a.directionId < b.directionId ? -1 : 1));
  return {
    salary: seenFrom(home),
    general: seenFrom(notAdwave(home) ?? first),
  };
}

const notAdwave = (own: Membership | undefined) =>
  own?.adwavePay ? undefined : own;
