import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  GrantResponse,
  RoleInfoResponse,
  SessionResponse,
  SessionUserResponse,
} from '../../shared/api/schema';
import {
  onSessionLost,
  refreshSession,
  setAccessToken,
} from '../../shared/api/session';
import * as auth from './api';
import { rolesQuery } from './api';

/** Право из /auth/me. Интерфейс по нему прячет недоступное, доступ проверяет backend. */
export type Permission = GrantResponse['permission'];

type AuthContextValue = {
  user: SessionUserResponse | null;
  /** Сессия восстанавливается по cookie после перезагрузки */
  loading: boolean;
  /** Все роли CRM с названиями; пусто, если список не загрузился. */
  roles: RoleInfoResponse[];
  /** Право есть хотя бы в одной области; какие записи видны, решает backend. */
  can: (permission: Permission) => boolean;
  /** Названия ролей через запятую; неизвестная роль показывается кодом. */
  roleNames: (codes: string[]) => string;
  login: (email: string, password: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  /** Бросает ошибку, если сервер не подтвердил выход: сессия ещё действует */
  logout: (scope?: 'current' | 'all') => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<SessionUserResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const { data: roles = [] } = useQuery({
    ...rolesQuery,
    enabled: user !== null,
  });

  const startSession = useCallback((session: SessionResponse) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
  }, []);

  /** Данные прежнего пользователя не должны остаться в кэше. */
  const endSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    onSessionLost(endSession);
    // После перезагрузки страницы токена в памяти нет: сессия восстанавливается по cookie
    refreshSession()
      .then((session) => {
        if (session) startSession(session);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [startSession, endSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      roles,
      can: (permission) =>
        user?.grants.some((grant) => grant.permission === permission) ?? false,
      roleNames: (codes) =>
        codes
          .map(
            (code) => roles.find((role) => role.code === code)?.nameRu ?? code,
          )
          .join(', '),
      login: async (email, password) => {
        startSession(await auth.login(email, password));
      },
      changePassword: async (current, next) => {
        startSession(await auth.changePassword(current, next));
      },
      logout: async (scope = 'current') => {
        await auth.logout(scope);
        endSession();
      },
    }),
    [user, loading, roles, startSession, endSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
