import { useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function AppLayout() {
  const { user, loading, logout, can, roleNames } = useAuth();
  const canManageUsers = can('users.manage');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const location = useLocation();

  const nav = useMemo(() => {
    const items = [
      { to: '/directories/services', label: 'Услуги' },
      { to: '/directories/packages', label: 'Пакеты' },
      { to: '/directories/employees', label: 'Сотрудники' },
    ];
    if (canManageUsers) {
      items.push({ to: '/users', label: 'Пользователи' });
    }
    return items;
  }, [canManageUsers]);

  if (loading) {
    return <div className="state">Загрузка…</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  async function onLogout(scope: 'current' | 'all') {
    setLogoutError('');
    try {
      await logout(scope);
    } catch (err) {
      // Пока сервер не подтвердил выход, сессия действует: об этом нужно сказать
      setLogoutError(`Выйти не удалось. ${errorMessage(err, '')}`);
    }
  }

  const activeNav = nav.find((item) => location.pathname.startsWith(item.to));
  const title =
    activeNav?.label ??
    (location.pathname.startsWith('/users') ? 'Пользователи' : 'Справочники');

  const subtitle = location.pathname.startsWith('/users')
    ? 'Учётные записи CRM: создание и назначение ролей.'
    : location.pathname.includes('/employees')
      ? 'Справочник исполнителей: ставки, специализации и ответственный менеджер.'
      : 'Перетащите карточку между колонками. На карточке — сотрудник и срок действия.';

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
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
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `nav-item${isActive ? ' active' : ''}`
              }
              onClick={() => setSidebarOpen(false)}
            >
              <span className="nav-dot" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <strong>{user.fullName}</strong>
            {roleNames(user.roles)}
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
        <header className="topbar">
          <div>
            <button
              type="button"
              className="btn btn-secondary mobile-nav-toggle"
              onClick={() => setSidebarOpen(true)}
            >
              Меню
            </button>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
        </header>
        <div className="board-area">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
