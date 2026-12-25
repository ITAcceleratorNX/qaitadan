import type { BasisLine } from './api';

type Placed = Pick<BasisLine, 'project' | 'assignment'>;

export interface RoleGroup<T> {
  id: string;
  name: string | null;
  lines: T[];
}
export interface ProjectGroup<T> {
  id: string;
  /** null — вне проектов: общий оклад и общие поправки */
  name: string | null;
  roles: RoleGroup<T>[];
}

const groupBy = <T>(items: readonly T[], keyOf: (item: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups];
};

/** Сначала то, что вне проектов, потом проекты по названию. */
const byName = (
  a: Pick<ProjectGroup<never>, 'name'>,
  b: Pick<ProjectGroup<never>, 'name'>,
) => {
  if (a.name === null) return -1;
  if (b.name === null) return 1;
  return a.name.localeCompare(b.name, 'ru');
};

/** Получатель → проект → роль → основание (ТЗ 3.2 §7). */
export const groupLines = <T extends Placed>(
  lines: readonly T[],
): ProjectGroup<T>[] =>
  groupBy(lines, ({ project }) => project?.id ?? '')
    .map(([id, own]) => ({
      id,
      name: own[0]?.project?.name ?? null,
      roles: groupBy(own, ({ assignment }) => assignment?.id ?? '').map(
        ([roleId, items]) => ({
          id: roleId,
          name: items[0]?.assignment?.roleName ?? null,
          lines: items,
        }),
      ),
    }))
    .sort(byName);
