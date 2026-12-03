import { Suspense, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { errorMessage } from '../shared/api/errors';
import { useAuth } from '../features/auth/AuthContext';
import { DirectionSwitcher } from '../features/references/DirectionSwitcher';
import { ReferencesProvider } from '../features/references/ReferencesContext';
import { ErrorBoundary } from '../shared/ui/ErrorBoundary';
import { Loading } from '../shared/ui/QueryState';
import { useSections } from './sections';

export function AppLayout() {
  const { user, loading, logout, roleNames } = useAuth();
  const nav = useSections();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const { pathname } = useLocation();

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  async function onLogout(scope: 'current' | 'all') {
    setLogoutError('');
    try {
      await logout(scope);
    } catch (error) {
      // Пока сервер не подтвердил выход, сессия действует: об этом нужно сказать
      setLogoutError(`Выйти не удалось. ${errorMessage(error)}`);
    }
  }

  // Например, роль закрыта, пока не согласован её доступ
  const hasAccess = nav.length > 0;
  const active = nav.find(({ path }) => pathname.startsWith(path));

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Закрыть меню"
          onClick={() => {
            setSidebarOpen(false);
          }}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-logo">Q</div>
          <div>
            <strong>Qaitadan</strong>
            <small>CRM pipeline</small>
          </div>
        </div>

        <nav className="sidebar-nav">
          {nav.map((section) => (
            <NavLink
              key={section.path}
              to={section.path}
              className={({ isActive }) =>
                `nav-item${isActive ? ' active' : ''}`
              }
              onClick={() => {
                setSidebarOpen(false);
              }}
            >
              <span className="nav-dot" />
              {section.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <strong>{user.fullName}</strong>
            {roleNames(user.roles.map(({ role }) => role))}
          </div>
          {logoutError && (
            <div className="error-banner" role="alert">
              {logoutError}
            </div>
          )}
          <Link className="btn btn-sidebar" to="/change-password">
            Сменить пароль
          </Link>
          <button
            className="btn btn-sidebar"
            type="button"
            onClick={() => void onLogout('all')}
          >
            Выйти на всех устройствах
          </button>
          <button
            className="btn btn-sidebar"
            type="button"
            onClick={() => void onLogout('current')}
          >
            Выйти
          </button>
        </div>
      </aside>

      <div className="shell-main">
        <ReferencesProvider>
          <header className="topbar">
            <div>
              <button
                type="button"
                className="btn btn-secondary mobile-nav-toggle"
                onClick={() => {
                  setSidebarOpen(true);
                }}
              >
                Меню
              </button>
              <h1>{hasAccess ? active?.label : 'Доступа пока нет'}</h1>
              <p>
                {hasAccess
                  ? active?.subtitle
                  : 'У вашей роли ещё нет прав. Обратитесь к администратору.'}
              </p>
            </div>
            {active?.byDirection && <DirectionSwitcher />}
          </header>
          <main className="board-area">
            {hasAccess && (
              <ErrorBoundary resetKey={pathname}>
                <Suspense fallback={<Loading />}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            )}
          </main>
        </ReferencesProvider>
      </div>
    </div>
  );
}
