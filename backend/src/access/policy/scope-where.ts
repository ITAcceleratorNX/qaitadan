import type { AccessContext } from './access-context';
import type { Permission, Scope } from './permissions';

type LimitedScope = Exclude<Scope, 'ALL'>;

/**
 * Условие Prisma для одной области. null — область неприменима (например, нет сотрудника).
 * Не возвращайте {} и поля со значением undefined: Prisma считает их отсутствием фильтра.
 */
type ScopeFilter<TWhere> = (access: AccessContext) => TWhere | null;

/**
 * Область видимости как фильтр в запросе к БД, а не после выборки (ADR-8).
 * Условия описывает модуль-владелец данных, здесь — только общее правило:
 *   ALL → без ограничений; иначе объединение условий; нет ни одного → пустой результат
 *   (Prisma возвращает пустой список для OR: []).
 */
export function scopeWhere<TWhere extends object>(
  access: AccessContext,
  permission: Permission,
  filters: Readonly<Partial<Record<LimitedScope, ScopeFilter<TWhere>>>>,
): { OR?: TWhere[] } {
  const scopes = access.scopesFor(permission);
  if (scopes.has('ALL')) return {};

  const conditions: TWhere[] = [];
  for (const scope of scopes) {
    if (scope === 'ALL') continue;
    const condition = filters[scope]?.(access);
    if (condition) conditions.push(condition);
  }
  return { OR: conditions };
}
