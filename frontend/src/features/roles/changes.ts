import type { AccountLevel } from '../../shared/api/schema';
import {
  diffGrants,
  levelOf,
  missingRequirements,
  type Catalog,
  type Requirement,
} from './grants';
import { LEVEL_NAMES, compareLevels, people } from './levels';
import type { RoleValues } from './schema';

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export type Changes = {
  dirty: boolean;
  /** Строка над кнопками: сколько и чего не сохранено */
  summary: string;
  /** Предупреждение: уровень, направления, недостающие права */
  warning: string | null;
  level: AccountLevel;
  missing: Requirement[];
};

/**
 * Что изменилось в роли по сравнению с сохранённой. Запреты окончательно проверяет
 * backend в предпросмотре; здесь — подсказки, пока роль редактируют.
 */
export function describeChanges(
  catalog: Catalog,
  saved: RoleValues | null,
  values: RoleValues,
  holders: number,
): Changes {
  const level = levelOf(catalog, values.grants);
  const missing = missingRequirements(catalog, values.grants);
  const base = saved ?? { ...values, grants: [] };
  const { added, changed, removed } = diffGrants(base.grants, values.grants);
  const metaChanged =
    saved !== null &&
    (values.name !== saved.name ||
      values.description !== saved.description ||
      values.directionMode !== saved.directionMode ||
      !sameIds(values.directionIds, saved.directionIds));
  const dirty =
    saved === null ||
    metaChanged ||
    added.length + changed.length + removed.length > 0;

  const summary =
    saved === null
      ? 'Новая роль, ещё не сохранена'
      : dirty
        ? `Не сохранено: добавлено ${String(added.length)}, изменено ${String(
            changed.length + (metaChanged ? 1 : 0),
          )}, убрано ${String(removed.length)}`
        : 'Изменений нет';

  return {
    dirty,
    summary,
    warning: warningFor(catalog, saved, values, holders, level, missing),
    level,
    missing,
  };
}

function warningFor(
  catalog: Catalog,
  saved: RoleValues | null,
  values: RoleValues,
  holders: number,
  level: AccountLevel,
  missing: Requirement[],
): string | null {
  if (values.directionMode === 'FIXED' && values.directionIds.length === 0)
    return 'Отметьте хотя бы одно направление.';
  if (missing.length > 0)
    return 'Некоторым правам нужны другие: они отмечены в списке.';
  if (saved === null) return null;
  const was = levelOf(catalog, saved.grants);
  const shift = `«${LEVEL_NAMES[was]}» → «${LEVEL_NAMES[level]}»`;
  if (compareLevels(level, was) > 0)
    return holders > 0
      ? `Уровень повысился бы: ${shift}. У роли ${people(holders)}, поэтому повысить его нельзя: создайте новую роль.`
      : `Уровень повысится: ${shift}.`;
  if (compareLevels(level, was) < 0)
    return `Уровень понизится: ${shift}. Учётными записями с этой ролью сможет управлять администратор.`;
  return null;
}
