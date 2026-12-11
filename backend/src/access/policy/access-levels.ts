import type { Permission, Scope } from './permissions';

/** Типы каталога доступа и функции, которыми он собран (access-catalog.ts). */

export const ACCESS_SECTIONS = {
  SALES: 'Продажи',
  CONTRACTS: 'Договоры',
  PROJECTS: 'Проекты',
  WORK: 'Задачи и календарь',
  TEAM: 'Команда',
  MONEY: 'Деньги',
  ANALYTICS: 'Аналитика',
  SYSTEM: 'Справочники и система',
} as const;

export type AccessSection = keyof typeof ACCESS_SECTIONS;

/** Уровень доступа к ресурсу. Каждый следующий уровень включает разрешения предыдущего. */
export interface AccessLevel {
  readonly code: string;
  readonly name: string;
  readonly permissions: readonly Permission[];
  /** Области, в которых уровень можно выдать. */
  readonly scopes: readonly Scope[];
  /**
   * Открывает чужие деньги, себестоимость и маржу, ставки, личные данные или изменения
   * справочников. Роль с таким уровнем в любой области, кроме SELF, — уровня MANAGEMENT.
   */
  readonly sensitive: boolean;
  /** Что ещё должно быть у роли вместе с этим уровнем (проверяет настройка роли, PR-R3). */
  readonly requires: readonly AccessRequirement[];
}

/** Ресурс нужен вместе с другим: уровень не ниже указанного, в той же области или во всех. */
export interface AccessRequirement {
  readonly resource: string;
  readonly level: string;
}

export interface AccessResource {
  /** Хранится в role_grants.resource. */
  readonly code: string;
  readonly section: AccessSection;
  readonly name: string;
  /** От узкого к широкому. */
  readonly levels: readonly AccessLevel[];
}

interface LevelStep {
  readonly code: string;
  readonly name: string;
  /** Разрешения, которые уровень добавляет к предыдущему. */
  readonly adds: readonly Permission[];
  /** Не задано — как у предыдущего уровня. */
  readonly scopes?: readonly Scope[];
  /** Чувствительность не снимается на следующих уровнях. */
  readonly sensitive?: true;
  /** Требования, которые уровень добавляет к требованиям ресурса и предыдущего уровня. */
  readonly requires?: readonly AccessRequirement[];
}

export const READ = 'Только чтение';
export const WRITE = 'Чтение и запись';

/** Уровни вкладываются по построению: каждый следующий — предыдущий плюс adds. */
export function resource(
  code: string,
  section: AccessSection,
  name: string,
  steps: readonly LevelStep[],
  requires: readonly AccessRequirement[] = [],
): AccessResource {
  const levels: AccessLevel[] = [];
  for (const step of steps) {
    const previous = levels.at(-1);
    levels.push({
      code: step.code,
      name: step.name,
      permissions: [...(previous?.permissions ?? []), ...step.adds],
      scopes: step.scopes ?? previous?.scopes ?? [],
      sensitive: step.sensitive ?? previous?.sensitive ?? false,
      requires: [...(previous?.requires ?? requires), ...(step.requires ?? [])],
    });
  }
  return { code, section, name, levels };
}

/** Ресурс с одним уровнем: READ — «Только чтение», иначе ALLOWED — «Разрешено». */
export function single(
  code: string,
  section: AccessSection,
  name: string,
  step: Omit<LevelStep, 'code' | 'name'> & { readonly name?: string },
  requires: readonly AccessRequirement[] = [],
): AccessResource {
  const level =
    step.name === READ
      ? { code: 'READ', name: READ }
      : { code: 'ALLOWED', name: step.name ?? 'Разрешено' };
  return resource(code, section, name, [{ ...step, ...level }], requires);
}

export const needs = (
  resourceCode: string,
  level: string,
): AccessRequirement => ({
  resource: resourceCode,
  level,
});
