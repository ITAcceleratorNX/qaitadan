import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { roleNames } from '../features/users/roles';
import { errorMessage } from '../shared/api/errors';
import { Button, buttonClass } from '../shared/ui/Button';
import { Icon } from '../shared/ui/Icon';
import { MemberAvatar } from '../shared/ui/MemberBadge';

/**
 * Профиль в верхней панели: кто вошёл, с какими ролями, смена пароля и выход.
 * Панель закрывается по Escape и щелчку мимо неё.
 */
export function ProfileMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!user) return null;

  async function onLogout(scope: 'current' | 'all') {
    setError('');
    try {
      await logout(scope);
    } catch (failure) {
      // Пока сервер не подтвердил выход, сессия действует: об этом нужно сказать
      setError(`Выйти не удалось. ${errorMessage(failure)}`);
    }
  }

  return (
    <div className="profile-menu" ref={root}>
      <button
        ref={toggle}
        className="profile-toggle"
        type="button"
        aria-label={`Профиль: ${user.fullName}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((current) => !current);
        }}
      >
        <MemberAvatar fullName={user.fullName} />
        <span className="profile-name">{user.fullName}</span>
        <Icon name="chevronDown" />
      </button>

      <div className="profile-panel" id={panelId} hidden={!open}>
        <div className="profile-summary">
          <strong>{user.fullName}</strong>
          <span>{user.email}</span>
          <span>{roleNames(user.roles)}</span>
        </div>
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
        <Link
          className={buttonClass({
            variant: 'ghost',
            className: 'profile-action',
          })}
          to="/change-password"
        >
          <Icon name="lock" />
          Сменить пароль
        </Link>
        <Button
          variant="ghost"
          icon="logout"
          className="profile-action"
          onClick={() => void onLogout('all')}
        >
          Выйти на всех устройствах
        </Button>
        <Button
          variant="ghost"
          icon="logout"
          className="profile-action"
          onClick={() => void onLogout('current')}
        >
          Выйти
        </Button>
      </div>
    </div>
  );
}
