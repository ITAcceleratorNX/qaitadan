import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, setToken, hasToken } from '../api/client';
import { listRoles, type RoleInfo } from '../api/users';

/** Разрешения, от которых зависит интерфейс. Доступ к данным проверяет backend. */
export type Permission =
  | 'catalog.write'
  | 'employees.write'
  | 'compensation.write'
  | 'users.manage'
  | 'users.grant_privileged';

export type User = {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  employeeId: string | null;
  permissions: string[];
  isActive: boolean;
};

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  /** Все роли CRM с названиями; пусто, если список не загрузился. */
  roles: RoleInfo[];
  can: (permission: Permission) => boolean;
  /** Названия ролей через запятую; неизвестная роль показывается кодом. */
  roleNames: (codes: string[]) => string;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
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

  const refresh = useCallback(async () => {
    if (!hasToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api<User>('/auth/me');
      setUser(me);
      await loadRoles();
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [loadRoles]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api<{ accessToken: string; user: User }>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        },
      );
      setToken(data.accessToken);
      setUser(data.user);
      await loadRoles();
    },
    [loadRoles],
  );

  const logout = useCallback(async () => {
    try {
      if (hasToken()) await api('/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setToken(null);
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: Permission) => user?.permissions.includes(permission) ?? false,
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
    () => ({ user, loading, roles, can, roleNames, login, logout, refresh }),
    [user, loading, roles, can, roleNames, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
