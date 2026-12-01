import { useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth, type Permission } from '../auth/AuthContext';
import { ReferencesProvider } from '../references/ReferencesContext';
import { DirectionSwitcher } from './DirectionSwitcher';

const CATALOG_SUBTITLE =
  'Перетащите карточку между колонками. На карточке — сотрудник и срок действия.';

type Section = {
  to: string;
  label: string;
  subtitle: string;
  permission: Permission;
  /** Записи раздела относятся к направлениям */
  byDirection?: boolean;
};

const SECTIONS: Section[] = [
  {
    to: '/directories/services',
    label: 'Услуги',
    subtitle: CATALOG_SUBTITLE,
    permission: 'catalog.read',
    byDirection: true,
  },
  {
    to: '/directories/packages',
    label: 'Пакеты',
    subtitle: CATALOG_SUBTITLE,
    permission: 'catalog.read',
    byDirection: true,
  },
  {
    to: '/directories/employees',
    label: 'Сотрудники',
    subtitle:
      'Сотрудники и внешние исполнители: специализации, направления и ответственный менеджер.',
    permission: 'employees.read',
    byDirection: true,
  },
  {
    to: '/users',
    label: 'Пользователи',
    subtitle: 'Учётные записи CRM: создание и назначение ролей.',
    permission: 'users.manage',
  },
  {
    to: '/access-log',
    label: 'Журнал доступов',
    subtitle: 'Вход, пароли, роли и отключение учётных записей.',
    permission: 'access_log.read',
  },
];

export function AppLayout() {
  const { user, loading, logout, can, roleNames } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const location = useLocation();

  const nav = useMemo(
    () => SECTIONS.filter((section) => can(section.permission)),
    [can],
  );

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

  // Например, роль закрыта, пока не согласован её доступ
  const hasAccess = nav.length > 0;
  const activeNav = nav.find((item) => location.pathname.startsWith(item.to));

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
                onClick={() => setSidebarOpen(true)}
              >
                Меню
              </button>
              <h1>{hasAccess ? activeNav?.label : 'Доступа пока нет'}</h1>
              <p>
                {hasAccess
                  ? activeNav?.subtitle
                  : 'У вашей роли ещё нет прав. Обратитесь к администратору.'}
              </p>
            </div>
            {activeNav?.byDirection && <DirectionSwitcher />}
          </header>
          <div className="board-area">{hasAccess && <Outlet />}</div>
        </ReferencesProvider>
      </div>
    </div>
  );
}
