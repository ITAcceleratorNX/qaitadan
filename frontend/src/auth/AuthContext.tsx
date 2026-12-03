import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  onSessionLost,
  refreshSession,
  setAccessToken,
  type SessionResponse,
} from '../api/client';
import { listRoles, type RoleAssignment, type RoleInfo } from '../api/users';
import { setReportedUser } from '../monitoring';

/** Разрешения, от которых зависит интерфейс. Доступ к данным проверяет backend. */
export type Permission =
  | 'catalog.read'
  | 'catalog.write'
  | 'employees.read'
  | 'employees.contacts.read'
  | 'employees.write'
  | 'compensation.read'
  | 'compensation.write'
  | 'references.read'
  | 'personal_data.erase'
  | 'access_log.read'
  | 'users.manage'
  | 'users.manage.standard'
  | 'users.manage.management';

export type User = {
  id: string;
  email: string;
  fullName: string;
  roles: RoleAssignment[];
  employeeId: string | null;
  /** Права с областями и направлениями (null — все): одно право может быть в нескольких областях */
  grants: {
    permission: string;
    scope: string;
    directionIds: string[] | null;
  }[];
  isActive: boolean;
  /** Действует одноразовый пароль: до его смены доступна только страница смены пароля */
  mustChangePassword: boolean;
};

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  /** Все роли CRM с названиями; пусто, если список не загрузился. */
  roles: RoleInfo[];
  /** Право есть хотя бы в одной области; какие записи видны, решает backend. */
  can: (permission: Permission) => boolean;
  /** Названия ролей через запятую; неизвестная роль показывается кодом. */
  roleNames: (codes: string[]) => string;
  login: (email: string, password: string) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
  /** Бросает ошибку, если сервер не подтвердил выход: сессия ещё действует */
  logout: (scope?: 'current' | 'all') => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<RoleInfo[]>([]);

  const loadRoles = useCallback(async () => {
    try {
      setRoles((await listRoles()).items);
    } catch {
      // Без названий интерфейс работает: вместо них показываются коды ролей
      setRoles([]);
    }
  }, []);

  const startSession = useCallback(
    async (session: SessionResponse<User>) => {
      setAccessToken(session.accessToken);
      setUser(session.user);
      await loadRoles();
    },
    [loadRoles],
  );

  const userId = user?.id ?? null;
  useEffect(() => setReportedUser(userId), [userId]);

  useEffect(() => {
    onSessionLost(() => setUser(null));
    // После перезагрузки страницы токена в памяти нет: сессия восстанавливается по cookie
    refreshSession<User>()
      .then((session) => session && startSession(session))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [startSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      await startSession(
        await api<SessionResponse<User>>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }),
      );
    },
    [startSession],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await startSession(
        await api<SessionResponse<User>>('/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        }),
      );
    },
    [startSession],
  );

  const logout = useCallback(async (scope: 'current' | 'all' = 'current') => {
    await api<void>(scope === 'all' ? '/auth/logout-all' : '/auth/logout', {
      method: 'POST',
    });
    setAccessToken(null);
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: Permission) =>
      user?.grants.some((grant) => grant.permission === permission) ?? false,
    [user],
  );

  const roleNames = useCallback(
    (codes: string[]) =>
      codes
        .map((code) => roles.find((r) => r.code === code)?.nameRu ?? code)
        .join(', '),
    [roles],
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      roles,
      can,
      roleNames,
      login,
      changePassword,
      logout,
    }),
    [user, loading, roles, can, roleNames, login, changePassword, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
