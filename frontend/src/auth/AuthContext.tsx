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

export type User = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
};

type RoleMeta = {
  code: string;
  currentApi: {
    manageDirectories?: boolean;
    readDirectories?: boolean;
    manageUsers?: boolean;
  };
};

const FALLBACK_USER_ROLES = new Set(['ADMIN']);

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  canManageDirectories: boolean;
  canManageUsers: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const FALLBACK_WRITE_ROLES = new Set(['ADMIN', 'OPERATIONS_DIRECTOR']);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [manageRoles, setManageRoles] = useState<Set<string> | null>(null);
  const [userManageRoles, setUserManageRoles] = useState<Set<string> | null>(
    null,
  );

  const loadRoleMatrix = useCallback(async () => {
    try {
      const data = await api<{ items: RoleMeta[] }>('/meta/roles');
      setManageRoles(
        new Set(
          data.items
            .filter((r) => r.currentApi?.manageDirectories)
            .map((r) => r.code),
        ),
      );
      setUserManageRoles(
        new Set(
          data.items
            .filter((r) => r.currentApi?.manageUsers)
            .map((r) => r.code),
        ),
      );
    } catch {
      setManageRoles(null);
      setUserManageRoles(null);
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
      await loadRoleMatrix();
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [loadRoleMatrix]);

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
      await loadRoleMatrix();
    },
    [loadRoleMatrix],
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

  const canManageDirectories = useMemo(() => {
    if (!user) return false;
    const roles = manageRoles ?? FALLBACK_WRITE_ROLES;
    return roles.has(user.role);
  }, [user, manageRoles]);

  const canManageUsers = useMemo(() => {
    if (!user) return false;
    const roles = userManageRoles ?? FALLBACK_USER_ROLES;
    return roles.has(user.role);
  }, [user, userManageRoles]);

  const value = useMemo(
    () => ({
      user,
      loading,
      canManageDirectories,
      canManageUsers,
      login,
      logout,
      refresh,
    }),
    [
      user,
      loading,
      canManageDirectories,
      canManageUsers,
      login,
      logout,
      refresh,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
