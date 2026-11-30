import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { listDirections, type Direction } from '../api/directories';
import {
  listUsers,
  resetUserPassword,
  setUserActive,
  type CrmUser,
  type RoleAssignment,
  type UserWithPassword,
} from '../api/users';
import { LEVEL_HINTS, useAccountLevels } from '../auth/accountLevels';
import { useAuth } from '../auth/AuthContext';
import { MemberBadge } from '../components/MemberBadge';
import { OneTimePasswordModal } from '../components/OneTimePasswordModal';
import { CreateUserModal } from './users/CreateUserModal';
import { EditRolesModal } from './users/EditRolesModal';

function formatLastLogin(value: string | null) {
  if (!value) return 'Ещё не входил';
  return new Date(value).toLocaleString('ru-KZ', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Almaty',
  });
}

export function UsersPage() {
  const { can, roleNames, user: currentUser } = useAuth();
  const { canManage, canChangeRoles } = useAccountLevels();
  const canManageUsers = can('users.manage');
  const [items, setItems] = useState<CrmUser[]>([]);
  const [directions, setDirections] = useState<Direction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CrmUser | null>(null);
  const [issued, setIssued] = useState<UserWithPassword | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [users, references] = await Promise.all([
        listUsers(),
        listDirections(),
      ]);
      setItems(users);
      setDirections(references.items);
    } catch (err) {
      setError(errorMessage(err, 'Ошибка загрузки'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManageUsers) void load();
  }, [canManageUsers, load]);

  if (!canManageUsers) {
    return <Navigate to="/directories/services" replace />;
  }

  /** Сначала показываем пароль: он доступен только в этом ответе */
  function onChanged(result: UserWithPassword) {
    setCreating(false);
    setEditing(null);
    if (result.oneTimePassword) setIssued(result);
    void load();
  }

  async function run(action: () => Promise<void>) {
    setError('');
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, 'Действие не выполнено'));
    }
  }

  function onResetPassword(target: CrmUser) {
    const question = `Сбросить пароль «${target.fullName}»? Прежний пароль и все сессии перестанут действовать.`;
    if (!confirm(question)) return;
    void run(async () => onChanged(await resetUserPassword(target.id)));
  }

  function onToggleActive(target: CrmUser) {
    const question = target.isActive
      ? `Отключить «${target.fullName}»? Доступ пропадёт сразу, все сессии завершатся.`
      : `Включить «${target.fullName}»?`;
    if (!confirm(question)) return;
    void run(async () => {
      await setUserActive(target.id, !target.isActive);
      await load();
    });
  }

  /** «Тимлид: Adwave»; роль, которая действует везде, — просто название */
  function describeRole({ role, directionIds }: RoleAssignment) {
    const names = directions
      .filter(({ id }) => directionIds?.includes(id))
      .map(({ name }) => name);
    const roleName = roleNames([role]);
    return names.length > 0 ? `${roleName}: ${names.join(', ')}` : roleName;
  }

  function renderActions(item: CrmUser) {
    if (item.id === currentUser?.id) return null;
    return (
      <div className="actions-stack">
        {canChangeRoles(item.level) && (
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => setEditing(item)}
          >
            Изменить роли
          </button>
        )}
        {canManage(item.level) ? (
          <>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => onResetPassword(item)}
            >
              Сбросить пароль
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => onToggleActive(item)}
            >
              {item.isActive ? 'Отключить' : 'Включить'}
            </button>
          </>
        ) : (
          <span className="muted-line">{LEVEL_HINTS[item.level]}</span>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <p className="hint" style={{ margin: 0 }}>
            Учётные записи CRM. У пользователя может быть несколько ролей, их
            права объединяются. РОП, тимлид, маркетолог и исполнитель работают
            только в выбранных направлениях. Собственные роли изменить нельзя.
            Кто управляет учётной записью, зависит от её ролей.
          </p>
        </div>
        <button className="btn" type="button" onClick={() => setCreating(true)}>
          + Пользователь
        </button>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="state">Загрузка…</div>
      ) : items.length === 0 ? (
        <div className="state">Пользователи не найдены</div>
      ) : (
        <div className="list-panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>Пользователь</th>
                <th>Email</th>
                <th>Роли</th>
                <th>Последний вход</th>
                <th>Статус</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.id}
                  className={item.isActive ? '' : 'is-archived'}
                >
                  <td>
                    <MemberBadge fullName={item.fullName} />
                  </td>
                  <td>{item.email}</td>
                  <td>
                    <div className="chip-list">
                      {item.roles.map((assignment) => (
                        <span className="chip" key={assignment.role}>
                          {describeRole(assignment)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    {formatLastLogin(item.lastLoginAt)}
                    {item.mustChangePassword && (
                      <div className="muted-line">Одноразовый пароль</div>
                    )}
                  </td>
                  <td>
                    <span
                      className={`status-pill ${item.isActive ? 'on' : 'off'}`}
                    >
                      {item.isActive ? 'Активен' : 'Отключён'}
                    </span>
                  </td>
                  <td className="actions-cell">{renderActions(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <CreateUserModal
          directions={directions}
          onClose={() => setCreating(false)}
          onCreated={onChanged}
        />
      )}
      {editing && (
        <EditRolesModal
          directions={directions}
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
      {issued?.oneTimePassword && (
        <OneTimePasswordModal
          fullName={issued.user.fullName}
          email={issued.user.email}
          password={issued.oneTimePassword}
          onClose={() => setIssued(null)}
        />
      )}
    </div>
  );
}
