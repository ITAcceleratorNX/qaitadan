import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import {
  AuthProvider,
  useAuth,
  type Permission,
} from '../features/auth/AuthContext';
import type { GrantResponse, SessionResponse } from '../shared/api/schema';
import { ConfirmProvider } from '../shared/ui/ConfirmDialog';
import { ToastProvider } from '../shared/ui/Toast';
import { API, fail, http, ok, server } from './server';

/** Сессия с нужными правами во всех направлениях. Данные вымышленные. */
export function sessionWith(permissions: Permission[]): SessionResponse {
  return sessionWithGrants(
    permissions.map((permission) => ({
      permission,
      scope: 'ALL',
      directionIds: null,
    })),
  );
}

/** Сессия с правами в заданных областях, как их отдаёт /auth/me. */
export function sessionWithGrants(grants: GrantResponse[]): SessionResponse {
  return {
    accessToken: 'test-access-token',
    expiresInSeconds: 900,
    user: {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'tester@qaitadan.local',
      fullName: 'Тестовый Пользователь',
      roles: [
        {
          roleId: '00000000-0000-4000-8000-0000000000b1',
          name: 'Администратор',
          directionIds: null,
        },
      ],
      isActive: true,
      mustChangePassword: false,
      lastLoginAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      employeeId: null,
      grants,
    },
  };
}

/** Как AppLayout: экран появляется, когда сессия уже восстановлена. */
function SignedIn({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? children : null;
}

/**
 * Приложение вокруг компонента: кэш запросов, маршруты, уведомления, диалог подтверждения
 * и сессия.
 * Без session сессии нет: восстановить её по cookie не получится.
 */
export function renderWithProviders(
  ui: ReactNode,
  { route = '/', session }: { route?: string; session?: SessionResponse } = {},
) {
  server.use(
    http.post(`${API}/auth/refresh`, () =>
      session ? ok(session) : fail(401, 'UNAUTHORIZED', 'Сессии нет'),
    ),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    user: userEvent.setup(),
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>
          <ToastProvider>
            <ConfirmProvider>
              <AuthProvider>
                {session ? <SignedIn>{ui}</SignedIn> : ui}
              </AuthProvider>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

/** Страница списка, как её отдаёт backend. */
export const page = <T,>(items: T[]) => ({
  items,
  meta: { total: items.length, page: 1, limit: 100 },
});
