import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  ManagedUserResponse,
  UserWithPasswordResponse,
} from '../../shared/api/schema';
import { formatDateTime } from '../../shared/lib/format';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { MemberBadge } from '../../shared/ui/MemberBadge';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { LEVEL_HINTS, useAccountLevels } from '../auth/accountLevels';
import { useAuth } from '../auth/AuthContext';
import { USERS_KEY, usersApi, usersQuery } from './api';
import { CreateUserModal } from './CreateUserModal';
import { EditRolesModal } from './EditRolesModal';
import { OneTimePasswordModal } from './OneTimePasswordModal';
import { useDescribeRole } from './useDescribeRole';

type User = ManagedUserResponse;

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const describeRole = useDescribeRole();
  const { canManage, canChangeRoles } = useAccountLevels();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [issued, setIssued] = useState<UserWithPasswordResponse | null>(null);
  const { data: items = [], isPending, error } = useQuery(usersQuery);
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: USERS_KEY }),
  });

  /** Сначала показываем пароль: он доступен только в этом ответе */
  function onChanged(result: UserWithPasswordResponse) {
    setCreating(false);
    setEditing(null);
    if (result.oneTimePassword) setIssued(result);
  }

  async function onResetPassword(target: User) {
    const confirmed = await confirm({
      title: 'Сбросить пароль?',
      message: `Прежний пароль «${target.fullName}» и все сессии перестанут действовать. Система покажет новый одноразовый пароль.`,
      confirmLabel: 'Сбросить',
      danger: true,
    });
    if (!confirmed) return;
    action.mutate(async () => {
      onChanged(await usersApi.resetPassword(target.id));
    });
  }

  async function onToggleActive(target: User) {
    const confirmed = await confirm(
      target.isActive
        ? {
            title: 'Отключить учётную запись?',
            message: `Доступ «${target.fullName}» пропадёт сразу, все сессии завершатся.`,
            confirmLabel: 'Отключить',
            danger: true,
          }
        : {
            title: 'Включить учётную запись?',
            message: `«${target.fullName}» снова сможет войти.`,
            confirmLabel: 'Включить',
          },
    );
    if (confirmed) {
      action.mutate(() => usersApi.setActive(target.id, !target.isActive));
    }
  }

  function renderActions(item: User) {
    if (item.id === currentUser?.id) return null;
    return (
      <div className="actions-stack">
        {canChangeRoles(item.level) && (
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => {
              setEditing(item);
            }}
          >
            Изменить роли
          </button>
        )}
        {canManage(item.level) ? (
          <>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => void onResetPassword(item)}
            >
              Сбросить пароль
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => void onToggleActive(item)}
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
          <p className="hint toolbar-hint">
            Учётные записи CRM. У пользователя может быть несколько ролей, их
            права объединяются. РОП, тимлид, маркетолог и исполнитель работают
            только в выбранных направлениях. Собственные роли изменить нельзя.
            Кто управляет учётной записью, зависит от её ролей.
          </p>
        </div>
        <button
          className="btn"
          type="button"
          onClick={() => {
            setCreating(true);
          }}
        >
          + Пользователь
        </button>
      </div>

      <ErrorBanner error={error ?? action.error} />

      {isPending ? (
        <Loading />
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
                <th>
                  <span className="visually-hidden">Действия</span>
                </th>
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
                    {item.lastLoginAt
                      ? formatDateTime(item.lastLoginAt)
                      : 'Ещё не входил'}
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
          onClose={() => {
            setCreating(false);
          }}
          onCreated={onChanged}
        />
      )}
      {editing && (
        <EditRolesModal
          user={editing}
          onClose={() => {
            setEditing(null);
          }}
          onSaved={onChanged}
        />
      )}
      {issued?.oneTimePassword && (
        <OneTimePasswordModal
          fullName={issued.user.fullName}
          email={issued.user.email}
          password={issued.oneTimePassword}
          onClose={() => {
            setIssued(null);
          }}
        />
      )}
    </div>
  );
}
