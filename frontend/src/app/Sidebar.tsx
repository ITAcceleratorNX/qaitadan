import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Icon } from '../shared/ui/Icon';
import type { Section } from './sections';

const COLLAPSED_KEY = 'qaitadan-sidebar';

/** Свёрнутое меню запоминается в браузере. На узком экране меню выезжает и не сворачивается. */
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSED_KEY) === 'collapsed',
  );
  useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? 'collapsed' : 'expanded');
  }, [collapsed]);
  return [
    collapsed,
    () => {
      setCollapsed((current) => !current);
    },
  ] as const;
}

export function Sidebar({
  sections,
  collapsed,
  onToggleCollapsed,
  open,
  onClose,
}: {
  sections: readonly Section[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Выехало на узком экране */
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const classes = ['sidebar', open && 'is-open', collapsed && 'is-collapsed']
    .filter(Boolean)
    .join(' ');

  return (
    <>
      {open && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Закрыть меню"
          onClick={onClose}
        />
      )}

      <aside className={classes} id="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-logo" aria-hidden="true">
            Q
          </div>
          <div className="sidebar-brand-text">
            <strong>Qaitadan</strong>
            <small>CRM</small>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Разделы">
          {sections.map(({ path, label, icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              className={({ isActive }) =>
                `nav-item${isActive ? ' active' : ''}`
              }
              // Свёрнутое меню: название всплывает при наведении, диктор читает его всегда
              title={collapsed ? label : undefined}
              onClick={onClose}
            >
              <Icon name={icon} />
              <span className="nav-label">{label}</span>
            </NavLink>
          ))}
        </nav>

        <button
          className="nav-item sidebar-collapse"
          type="button"
          title={collapsed ? 'Развернуть меню' : undefined}
          onClick={onToggleCollapsed}
        >
          <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} />
          <span className="nav-label">
            {collapsed ? 'Развернуть меню' : 'Свернуть меню'}
          </span>
        </button>
      </aside>
    </>
  );
}
