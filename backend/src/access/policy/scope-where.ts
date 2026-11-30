import type { AccessContext } from './access-context';
import type { LimitedScope, Permission } from './permissions';

/**
 * Условие Prisma для одной области. null — область неприменима (например, нет сотрудника).
 * Не возвращайте {} и поля со значением undefined: Prisma считает их отсутствием фильтра.
 */
type ScopeFilter<TWhere> = (access: AccessContext) => TWhere | null;

/** Ложно для любой записи: подходит таблицам с полем id. */
interface Nothing {
  id: { in: never[] };
}

export interface ScopeCondition<TWhere> {
  AND?: ({ OR: TWhere[] } | Nothing)[];
}

/**
 * Область видимости как фильтр в запросе к БД, а не после выборки (ADR-8).
 * Условия описывает модуль-владелец данных, здесь — только общее правило:
 *   ALL → без ограничений; иначе объединение условий; нет ни одного → ничего не видно.
 *
 * «Ничего» — это id in [], а не OR: []: внутри AND Prisma отбрасывает пустой OR, и запрос
 * возвращает все записи (access-scope.int-spec.ts). Всё лежит в AND, чтобы при
 * объединении через ... область не перезаписали id или OR с условиями поиска. Если нужен
 * свой AND, добавьте область в него: { AND: [scopeWhere(…), …] }.
 */
export function scopeWhere<TWhere extends object>(
  access: AccessContext,
  permission: Permission,
  filters: Readonly<Partial<Record<LimitedScope, ScopeFilter<TWhere>>>>,
): ScopeCondition<TWhere> {
  const scopes = access.scopesFor(permission);
  if (scopes.has('ALL')) return {};

  const conditions: TWhere[] = [];
  for (const scope of scopes) {
    if (scope === 'ALL') continue;
    const condition = filters[scope]?.(access);
    if (condition) conditions.push(condition);
  }
  return {
    AND: [conditions.length > 0 ? { OR: conditions } : { id: { in: [] } }],
  };
}
