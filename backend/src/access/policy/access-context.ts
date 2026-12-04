import type { Role } from '@prisma/client';
import type { Grant, LimitedScope, Permission, Scope } from './permissions';
import { type RoleAssignment, needsDirections } from './role-assignment';
import { ROLE_GRANTS } from './role-grants';

/** Направления, в которых действует право; null — все. */
export type Directions = ReadonlySet<string> | null;

/** Входит ли запись в каждую из областей: { RESPONSIBLE: deal.responsibleUserId === userId }. */
export type ScopeMatches = Readonly<Partial<Record<LimitedScope, boolean>>>;

/** Право для фронтенда: directionIds null — во всех направлениях. */
export interface EffectiveGrant extends Grant {
  readonly directionIds: readonly string[] | null;
}

type ScopeMap = ReadonlyMap<Scope, Directions>;

const NO_SCOPES: ScopeMap = new Map();

/**
 * Личные области не зависят от направления: участник видит свою задачу, даже если сделка
 * или проект ему закрыты (ТЗ №2, стр. 30), а сотрудник — свои начисления за всё время.
 */
const PERSONAL_SCOPES: ReadonlySet<Scope> = new Set<Scope>([
  'PARTICIPANT',
  'SELF',
]);

/** Направления, в которых действует выданная роль; undefined — нигде. */
function directionsOf({
  role,
  directionIds,
}: RoleAssignment): Directions | undefined {
  if (!needsDirections(role)) return null;
  // Направления обязательны. Если их нет (например, после правки в БД), прав тоже нет
  return directionIds?.length ? new Set(directionIds) : undefined;
}

function unite(a: Directions | undefined, b: Directions): Directions {
  if (a === undefined) return b;
  return a === null || b === null ? null : new Set([...a, ...b]);
}

/**
 * Кто выполняет запрос и что ему можно (§6.1). Создаётся на каждый запрос из текущих
 * данных БД, поэтому смена ролей, направлений и деактивация действуют сразу.
 *
 * Права нескольких ролей — объединение троек «разрешение + область + направления»:
 * право одной роли не получает ни область, ни направления другой.
 */
export class AccessContext {
  private readonly permissions: ReadonlyMap<Permission, ScopeMap>;

  constructor(
    readonly userId: string,
    readonly assignments: readonly RoleAssignment[],
    /** Действующий сотрудник, связанный с учётной записью; null — связи нет. */
    readonly employeeId: string | null,
    /** Сессия, в которой выполняется запрос. */
    readonly sessionId: string | null = null,
    /** Действует одноразовый пароль: до его смены прав нет. */
    readonly mustChangePassword = false,
    /** Бизнес-дата запроса: все проверки действующих назначений используют один день. */
    readonly businessDate: string | null = null,
  ) {
    const permissions = new Map<Permission, Map<Scope, Directions>>();
    for (const assignment of mustChangePassword ? [] : assignments) {
      const directions = directionsOf(assignment);
      if (directions === undefined) continue;

      for (const { permission, scope } of ROLE_GRANTS[assignment.role]) {
        const scopes =
          permissions.get(permission) ?? new Map<Scope, Directions>();
        const limit = PERSONAL_SCOPES.has(scope) ? null : directions;
        scopes.set(scope, unite(scopes.get(scope), limit));
        permissions.set(permission, scopes);
      }
    }
    this.permissions = permissions;
  }

  /** Разрешение есть хотя бы в одной области. Какие записи видны, решает scopesFor. */
  can(permission: Permission): boolean {
    return this.permissions.has(permission);
  }

  /** Области разрешения и направления, в которых действует каждая из них. */
  scopesFor(permission: Permission): ScopeMap {
    return this.permissions.get(permission) ?? NO_SCOPES;
  }

  /** Все права с областями и направлениями: по ним фронтенд показывает разделы и кнопки. */
  get grants(): EffectiveGrant[] {
    return [...this.permissions.keys()].sort().flatMap((permission) =>
      [...this.scopesFor(permission)]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([scope, directions]) => ({
          permission,
          scope,
          directionIds: directions && [...directions].sort(),
        })),
    );
  }

  /**
   * Действует ли разрешение на эту запись. Так для каждой записи отдельно выбираются её
   * поля: у РОП, который ещё и финансист, своя сделка открыта целиком, а в чужой видна
   * только сумма. Для выборок из БД — scopeWhere(). Непереданная область ничего не открывает.
   *
   * directionId — направление записи; null — оно ещё не выбрано или его не бывает,
   * тогда запись ограничивает только область.
   */
  allows(
    permission: Permission,
    directionId: string | null,
    matches: ScopeMatches,
  ): boolean {
    for (const [scope, directions] of this.scopesFor(permission)) {
      const inScope = scope === 'ALL' || matches[scope] === true;
      const inDirection =
        directions === null ||
        directionId === null ||
        directions.has(directionId);
      if (inScope && inDirection) return true;
    }
    return false;
  }

  /**
   * Роли пользователя, которые дают разрешение в направлении записи, в порядке ролей.
   * Нужны, чтобы записать, в каком качестве он действовал: роль согласовавшего договор.
   * Решения по коду роли не принимаются (ADR-26): для этого есть can() и allows().
   */
  rolesGranting(permission: Permission, directionId: string | null): Role[] {
    if (this.mustChangePassword) return [];
    return this.assignments.flatMap((assignment) => {
      const directions = directionsOf(assignment);
      if (directions === undefined) return [];
      const inDirection =
        directions === null ||
        directionId === null ||
        directions.has(directionId);
      const grants = ROLE_GRANTS[assignment.role].some(
        (grant) =>
          grant.permission === permission &&
          (inDirection || PERSONAL_SCOPES.has(grant.scope)),
      );
      return grants ? [assignment.role] : [];
    });
  }
}
