import type { AccessContext } from './access-context';
import type { LimitedScope, Permission } from './permissions';

/**
 * Условие Prisma для одной области. null — область неприменима (например, нет сотрудника).
 * Не возвращайте {} и поля со значением undefined: Prisma считает их отсутствием фильтра.
 */
type ScopeFilter<TWhere> = (access: AccessContext) => TWhere | null;

export interface ScopeFilters<TWhere> {
  /**
   * Запись относится к одному из направлений; null — у таких записей направления не бывает.
   * Если направление у записи может быть ещё не выбрано, добавьте сюда и это условие.
   */
  readonly direction: ((directionIds: string[]) => TWhere) | null;
  readonly scopes: Readonly<Partial<Record<LimitedScope, ScopeFilter<TWhere>>>>;
}

/** Ложно для любой записи: подходит таблицам с полем id. */
interface Nothing {
  id: { in: never[] };
}

export interface ScopeCondition<TWhere> {
  AND?: ({ OR: { AND: TWhere[] }[] } | Nothing)[];
}

/**
 * Область видимости как фильтр в запросе к БД, а не после выборки (ADR-8).
 * Условия описывает модуль-владелец данных, здесь — только общее правило: запись видна,
 * если входит в область и относится к направлению, в котором эта область действует.
 * Условия разных областей объединяются; нет ни одного → ничего не видно.
 *
 * «Ничего» — это id in [], а не OR: []: внутри AND Prisma отбрасывает пустой OR, и запрос
 * возвращает все записи (access-scope.int-spec.ts). Всё лежит в AND, чтобы при
 * объединении через ... область не перезаписали id или OR с условиями поиска. Если нужен
 * свой AND, добавьте область в него: { AND: [scopeWhere(…), …] }.
 */
export function scopeWhere<TWhere extends object>(
  access: AccessContext,
  permission: Permission,
  filters: ScopeFilters<TWhere>,
): ScopeCondition<TWhere> {
  const visible: { AND: TWhere[] }[] = [];

  for (const [scope, directions] of access.scopesFor(permission)) {
    const conditions: TWhere[] = [];
    if (scope !== 'ALL') {
      const inScope = filters.scopes[scope]?.(access);
      if (!inScope) continue;
      conditions.push(inScope);
    }
    if (directions && filters.direction) {
      conditions.push(filters.direction([...directions]));
    }
    // ALL во всех направлениях: ограничений нет, остальные области уже не важны
    if (conditions.length === 0) return {};
    visible.push({ AND: conditions });
  }

  return { AND: [visible.length > 0 ? { OR: visible } : { id: { in: [] } }] };
}
