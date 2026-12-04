import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
  onForbidden,
  onSessionLost,
  refreshSession,
  setAccessToken,
} from '../../shared/api/session';
import * as auth from './api';
import { rolesQuery } from './api';

/** Право из /auth/me. Интерфейс по нему прячет недоступное, доступ проверяет backend. */
export type Permission = GrantResponse['permission'];
export type Scope = GrantResponse['scope'];

type AuthContextValue = {
  user: SessionUserResponse | null;
  /** Сессия восстанавливается по cookie после перезагрузки */
  loading: boolean;
  /** Пользователь сам вышел: следующий вход начнётся с Главной, а не с его страницы */
  signedOut: boolean;
  /** Все роли CRM с названиями; пусто, если список не загрузился. */
  roles: RoleInfoResponse[];
  /** Право есть хотя бы в одной области; какие записи видны, решает backend. */
  can: (permission: Permission) => boolean;
  /** Области, в которых у пользователя есть право: «все», «своя команда», «свои» и т. д. */
  scopesOf: (permission: Permission) => Scope[];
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
  const [signedOut, setSignedOut] = useState(false);
  const { data: roles = [] } = useQuery({
    ...rolesQuery,
    enabled: user !== null,
  });

  const startSession = useCallback((session: SessionResponse) => {
    setAccessToken(session.accessToken);
    setSignedOut(false);
    setUser(session.user);
  }, []);

  /** Данные прежнего пользователя не должны остаться в кэше. */
  const endSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  /**
   * Сервер ответил 403: права могли отозвать, пока сессия действует. Перечитываем их,
   * чтобы меню и кнопки обновились без повторного входа. Одновременные 403 ждут один запрос.
   */
  const reloading = useRef<Promise<void> | null>(null);
  const reloadRights = useCallback(() => {
    reloading.current ??= auth
      .me()
      // Пока шёл запрос, пользователь мог выйти: тогда ответ уже не нужен
      .then((fresh) => {
        setUser((current) => (current?.id === fresh.id ? fresh : current));
      })
      // Не удалось — остаются прежние права; доступ всё равно проверяет backend
      .catch(() => undefined)
      .finally(() => {
        reloading.current = null;
      });
  }, []);

  // Права того же пользователя изменились: данные, полученные по старым правам, не показываем
  const rights = user ? JSON.stringify([user.roles, user.grants]) : null;
  const previousRights = useRef(rights);
  useEffect(() => {
    const previous = previousRights.current;
    previousRights.current = rights;
    if (previous !== null && rights !== null && previous !== rights) {
      void queryClient.resetQueries();
    }
  }, [rights, queryClient]);

  useEffect(() => {
    onSessionLost(endSession);
    onForbidden(reloadRights);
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
  }, [startSession, endSession, reloadRights]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      signedOut,
      roles,
      can: (permission) =>
        user?.grants.some((grant) => grant.permission === permission) ?? false,
      scopesOf: (permission) =>
        (user?.grants ?? [])
          .filter((grant) => grant.permission === permission)
          .map(({ scope }) => scope),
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
        setSignedOut(true);
        endSession();
      },
    }),
    [user, loading, signedOut, roles, startSession, endSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
