import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  ManagedUserResponse,
  UserWithPasswordResponse,
} from '../../shared/api/schema';
import { formatDateTime } from '../../shared/lib/format';
import { MemberBadge } from '../../shared/ui/MemberBadge';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../shared/ui/DataTable';
import {
  DirectionTag,
  EmptyState,
  StatusBadge,
} from '../../shared/ui/Feedback';
import { FilterBar } from '../../shared/ui/FilterBar';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import { LEVEL_HINTS, useAccountLevels } from '../auth/accountLevels';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { USERS_KEY, usersApi, usersQuery } from './api';
import { CreateUserModal } from './CreateUserModal';
import { EditRolesModal } from './EditRolesModal';
import { OneTimePasswordModal } from './OneTimePasswordModal';

type User = ManagedUserResponse;

export default function UsersPage() {
  const { user: currentUser, roleNames } = useAuth();
  const { directions } = useReferences();
  const { canManage, canChangeRoles } = useAccountLevels();
  const confirm = useConfirm();
  const toast = useToast();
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
      action.mutate(() => usersApi.setActive(target.id, !target.isActive), {
        onSuccess: () => {
          toast.success(
            target.isActive
              ? `Учётная запись отключена: ${target.fullName}`
              : `Учётная запись включена: ${target.fullName}`,
          );
        },
      });
    }
  }

  function actionsFor(item: User): RowAction[] {
    if (item.id === currentUser?.id) return [];
    const actions: RowAction[] = [];
    if (canChangeRoles(item.level)) {
      actions.push({
        label: 'Изменить роли',
        onClick: () => {
          setEditing(item);
        },
      });
    }
    if (canManage(item.level)) {
      actions.push(
        {
          label: 'Сбросить пароль',
          onClick: () => void onResetPassword(item),
          danger: true,
        },
        {
          label: item.isActive ? 'Отключить' : 'Включить',
          onClick: () => void onToggleActive(item),
          danger: item.isActive,
        },
      );
    }
    return actions;
  }

  function renderActions(item: User) {
    if (item.id === currentUser?.id) return null;
    return (
      <>
        <RowActions actions={actionsFor(item)} />
        {!canManage(item.level) && (
          <div className="muted-line">{LEVEL_HINTS[item.level]}</div>
        )}
      </>
    );
  }

  const columns: Column<User>[] = [
    {
      key: 'user',
      header: 'Пользователь',
      render: (item) => <MemberBadge fullName={item.fullName} />,
    },
    { key: 'email', header: 'Email', render: (item) => item.email },
    {
      key: 'roles',
      header: 'Роли',
      // Роль и метки её направлений; без меток роль действует во всех направлениях
      render: (item) => (
        <div className="role-list">
          {item.roles.map(({ role, directionIds }) => (
            <div className="role-line" key={role}>
              <span className="chip">{roleNames([role])}</span>
              {directions
                .filter(({ id }) => directionIds?.includes(id))
                .map(({ id, name, color }) => (
                  <DirectionTag key={id} name={name} color={color} />
                ))}
            </div>
          ))}
        </div>
      ),
    },
    {
      key: 'lastLogin',
      header: 'Последний вход',
      render: (item) => (
        <>
          {item.lastLoginAt
            ? formatDateTime(item.lastLoginAt)
            : 'Ещё не входил'}
          {item.mustChangePassword && (
            <div className="muted-line">Одноразовый пароль</div>
          )}
        </>
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      render: (item) => (
        <StatusBadge tone={item.isActive ? 'success' : 'neutral'}>
          {item.isActive ? 'Активен' : 'Отключён'}
        </StatusBadge>
      ),
    },
  ];

  return (
    <div>
      <FilterBar
        actions={
          <Button
            icon="plus"
            onClick={() => {
              setCreating(true);
            }}
          >
            Добавить пользователя
          </Button>
        }
      >
        <p className="hint">
          У пользователя может быть несколько ролей, их права объединяются. РОП,
          тимлид, маркетолог и исполнитель работают только в выбранных
          направлениях. Собственные роли изменить нельзя. Кто управляет учётной
          записью, зависит от её ролей.
        </p>
      </FilterBar>

      <ErrorBanner error={error ?? action.error} />

      <DataTable
        label="Пользователи"
        columns={columns}
        rows={items}
        rowKey={(item) => item.id}
        rowClassName={(item) => (item.isActive ? undefined : 'is-archived')}
        actions={renderActions}
        loading={isPending}
        empty={<EmptyState title="Пользователи не найдены" />}
      />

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
