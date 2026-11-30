import type { Role } from '@prisma/client';
import type { Grant, LimitedScope, Permission, Scope } from './permissions';
import { ROLE_GRANTS } from './role-grants';

const NO_SCOPES: ReadonlySet<Scope> = new Set();

/** Входит ли запись в каждую из областей: { RESPONSIBLE: deal.responsibleUserId === userId }. */
export type ScopeMatches = Readonly<Partial<Record<LimitedScope, boolean>>>;

/**
 * Кто выполняет запрос и что ему можно (§6.1). Создаётся на каждый запрос из текущих
 * данных БД, поэтому смена ролей и деактивация действуют сразу.
 *
 * Права нескольких ролей — объединение пар «разрешение + область», а не «старшая роль».
 */
export class AccessContext {
  private readonly scopes: ReadonlyMap<Permission, ReadonlySet<Scope>>;

  constructor(
    readonly userId: string,
    readonly roles: readonly Role[],
    /** Действующий сотрудник, связанный с учётной записью; null — связи нет. */
    readonly employeeId: string | null,
    /** Сессия, в которой выполняется запрос. */
    readonly sessionId: string | null = null,
    /** Действует одноразовый пароль: до его смены прав нет. */
    readonly mustChangePassword = false,
  ) {
    const scopes = new Map<Permission, Set<Scope>>();
    const granted = mustChangePassword
      ? []
      : roles.flatMap((r) => ROLE_GRANTS[r]);
    for (const { permission, scope } of granted) {
      scopes.set(
        permission,
        (scopes.get(permission) ?? new Set<Scope>()).add(scope),
      );
    }
    this.scopes = scopes;
  }

  /** Разрешение есть хотя бы в одной области. Какие записи видны, решает scopesFor. */
  can(permission: Permission): boolean {
    return this.scopes.has(permission);
  }

  scopesFor(permission: Permission): ReadonlySet<Scope> {
    return this.scopes.get(permission) ?? NO_SCOPES;
  }

  /** Все права с областями: по ним фронтенд показывает разделы и кнопки. */
  get grants(): Grant[] {
    return [...this.scopes.keys()]
      .sort()
      .flatMap((permission) =>
        [...this.scopesFor(permission)]
          .sort()
          .map((scope) => ({ permission, scope })),
      );
  }

  /**
   * Действует ли разрешение на эту запись. Так для каждой записи отдельно выбираются её
   * поля: у РОП, который ещё и финансист, своя сделка открыта целиком, а в чужой видна
   * только сумма. Для выборок из БД — scopeWhere(). Непереданная область ничего не открывает.
   */
  allows(permission: Permission, matches: ScopeMatches): boolean {
    for (const scope of this.scopesFor(permission)) {
      if (scope === 'ALL' || matches[scope]) return true;
    }
    return false;
  }
}
