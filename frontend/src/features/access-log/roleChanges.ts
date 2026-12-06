import type { AccessEventResponse } from '../../shared/api/schema';
import {
  diffGrants,
  grantLabel,
  type Catalog,
  type Grant,
} from '../roles/grants';

type Changes = NonNullable<AccessEventResponse['changes']>;

type Names = {
  /** Каталог доступа; без права roles.read его нет — права показываются кодами */
  catalog: Catalog | undefined;
  direction: (id: string) => string;
};

const list = <T>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : [];

/**
 * Изменение роли в журнале доступов (§5.3 плана ролей): название, режим и список
 * направлений, права — что появилось, изменилось и пропало, архив и восстановление.
 */
export function describeRoleChanges(
  changes: Changes,
  { catalog, direction }: Names,
): string[] {
  const { name, isActive, directionMode, directionIds, grants } = changes;
  const created = name !== undefined && name.from == null;
  const modeName = (code: unknown) =>
    catalog?.directionModes.find((mode) => mode.code === code)?.name ??
    String(code);
  const lines: string[] = [];

  if (name && !created)
    lines.push(`Название: «${String(name.from)}» → «${String(name.to)}»`);
  if (isActive && !created)
    lines.push(isActive.to ? 'Роль восстановлена' : 'Роль в архиве');
  if (directionMode)
    lines.push(
      created
        ? `Направления: ${modeName(directionMode.to)}`
        : `Направления: ${modeName(directionMode.from)} → ${modeName(directionMode.to)}`,
    );
  if (directionIds) {
    const before = list<string>(directionIds.from);
    const after = list<string>(directionIds.to);
    const added = after.filter((id) => !before.includes(id)).map(direction);
    const removed = before.filter((id) => !after.includes(id)).map(direction);
    if (added.length > 0)
      lines.push(`Добавлены направления: ${added.join(', ')}`);
    if (removed.length > 0)
      lines.push(`Убраны направления: ${removed.join(', ')}`);
  }
  if (grants) {
    const diff = diffGrants(list<Grant>(grants.from), list<Grant>(grants.to));
    const label = (grant: Grant) => grantLabel(catalog, grant);
    if (diff.added.length > 0)
      lines.push(`Появились права: ${diff.added.map(label).join('; ')}`);
    if (diff.changed.length > 0)
      lines.push(
        `Изменились права: ${diff.changed
          .map(({ from, to }) => `${label(from)} → ${label(to)}`)
          .join('; ')}`,
      );
    if (diff.removed.length > 0)
      lines.push(`Пропали права: ${diff.removed.map(label).join('; ')}`);
  }
  return lines;
}
