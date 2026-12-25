import { Suspense, useCallback, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { DirectionSwitcher } from '../features/references/DirectionSwitcher';
import { ReferencesProvider } from '../features/references/ReferencesContext';
import { RecordIdProvider } from '../shared/lib/recordId';
import { ErrorBoundary } from '../shared/ui/ErrorBoundary';
import { Icon } from '../shared/ui/Icon';
import { PageHeader } from '../shared/ui/PageHeader';
import { Loading } from '../shared/ui/QueryState';
import { ProfileMenu } from './ProfileMenu';
import { resolvePage, tabPath, type PageMatch } from './resolvePage';
import { useAllows, visibleSections } from './allows';
import type { Section, Tab } from './sections';
import { GroupNav, menuTabs } from './GroupNav';
import { Sidebar, useSidebarCollapsed } from './Sidebar';
import {
  ForbiddenPage,
  NoAccessPage,
  NotFoundPage,
  PlaceholderPage,
} from './StatusPages';

/** Пояснение — на самой странице, в шапке только код */
const TITLES = {
  forbidden: 'Ошибка 403',
  'not-found': 'Ошибка 404',
} as const;

/** Вкладки раздела. Одну вкладку показывать незачем: её название — в заголовке страницы. */
function SectionTabs({
  section,
  current,
}: {
  section: Section;
  current?: Tab;
}) {
  const items = menuTabs(section);
  if (items.length < 2) return null;
  return (
    <nav className="section-tabs" aria-label={`Вкладки: ${section.label}`}>
      {items.map(({ label, description, tabs }) => {
        const [first] = tabs;
        const active = tabs.some((tab) => tab.slug === current?.slug);
        return (
          <Link
            key={first.slug}
            to={tabPath(section, first)}
            // Назначение вкладки — по наведению: на экране его не повторяем
            title={description}
            aria-current={active ? 'page' : undefined}
            className={`section-tab${active ? ' active' : ''}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Workspace({
  match,
}: {
  match: Exclude<PageMatch, { kind: 'redirect' }>;
}) {
  if (match.kind === 'forbidden') return <ForbiddenPage />;
  if (match.kind === 'not-found') return <NotFoundPage />;
  const { section, tab, recordId } = match;
  // Карточка записи: заголовок с названием записи и возвратом к списку рисует она сама
  const Detail = recordId === undefined ? undefined : (tab ?? section).detail;
  if (Detail && recordId !== undefined)
    return (
      <>
        <SectionTabs section={section} current={tab} />
        <RecordIdProvider id={recordId}>
          <Detail />
        </RecordIdProvider>
      </>
    );
  const Page = (tab ?? section).page;
  const hasTabs = menuTabs(section).length >= 2;
  return (
    <>
      <SectionTabs section={section} current={tab} />
      <PageHeader
        title={hasTabs ? (tab?.group?.label ?? tab?.label) : tab?.label}
        // Вкладка уже подчёркнута: второй раз её название видит только диктор
        titleHidden={hasTabs}
      />
      {tab && <GroupNav section={section} current={tab} />}
      {Page ? <Page /> : <PlaceholderPage />}
    </>
  );
}

/**
 * Каркас CRM: меню слева, шапка с разделом и профилем, рабочая область.
 * Что показать по адресу, решает resolvePage(): так меню и страница не расходятся.
 */
export function AppLayout() {
  const { user, loading, signedOut } = useAuth();
  const allows = useAllows();
  const location = useLocation();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  if (loading) return <Loading />;
  if (!user) {
    // После входа вернёмся на ту же страницу: прямая ссылка не теряется.
    // После выхода — нет: следующим может войти другой пользователь
    return (
      <Navigate
        to="/login"
        replace
        state={signedOut ? undefined : { from: location }}
      />
    );
  }
  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  const sections = visibleSections(allows);
  const match = resolvePage(location.pathname, allows);
  if (match.kind === 'redirect') return <Navigate to={match.to} replace />;

  const hasAccess = sections.length > 0;
  const title = !hasAccess
    ? 'Доступа пока нет'
    : match.kind === 'page'
      ? match.section.label
      : TITLES[match.kind];

  return (
    <div className={`app-shell${collapsed ? ' is-collapsed' : ''}`}>
      <Sidebar
        sections={sections}
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
        open={sidebarOpen}
        onClose={closeSidebar}
      />

      <div className="shell-main">
        <ReferencesProvider>
          <header className="topbar">
            <button
              type="button"
              className="btn btn-secondary btn-icon mobile-nav-toggle"
              aria-label="Меню"
              aria-expanded={sidebarOpen}
              aria-controls="sidebar"
              onClick={() => {
                setSidebarOpen(true);
              }}
            >
              <Icon name="menu" />
            </button>
            <h1>{title}</h1>
            <div className="topbar-actions">
              {match.kind === 'page' && match.section.byDirection && (
                <DirectionSwitcher />
              )}
              <ProfileMenu />
            </div>
          </header>
          <main className="board-area">
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<Loading />}>
                {hasAccess ? <Workspace match={match} /> : <NoAccessPage />}
              </Suspense>
            </ErrorBoundary>
          </main>
        </ReferencesProvider>
      </div>
    </div>
  );
}
