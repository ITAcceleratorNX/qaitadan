import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap } from '../../shared/api/client';
import type {
  AccessEventResponse,
  RoleAssignmentResponse,
} from '../../shared/api/schema';
import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar } from '../../shared/ui/FilterBar';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { usersQuery } from '../users/api';
import { useDescribeRole } from '../users/useDescribeRole';
import { catalogQuery } from '../roles/api';
import { describeRoleChanges } from './roleChanges';

/** Этим значением backend заменяет данные обезличенного сотрудника. */
const ERASED = '[ERASED]';

/** Изменения, которые понятны без технических подробностей; остальные поля не показываем. */
function describeChanges(
  { changes }: AccessEventResponse,
  describeRole: (role: RoleAssignmentResponse) => string,
): string[] {
  const { roles, isActive, employeeId } = changes ?? {};
  const roleList = (value: unknown) =>
    ((value as RoleAssignmentResponse[] | null | undefined) ?? [])
      .map(describeRole)
      .join('; ') || 'нет';

  const lines: string[] = [];
  if (roles) {
    lines.push(`Роли: ${roleList(roles.from)} → ${roleList(roles.to)}`);
  }
  if (isActive) {
    lines.push(isActive.to ? 'Учётная запись включена' : 'Отключена');
  }
  if (employeeId?.to === ERASED) {
    lines.push('Изменена связь с карточкой, которую потом обезличили');
  } else if (employeeId) {
    lines.push(
      employeeId.to
        ? 'Связана с карточкой сотрудника'
        : 'Связь с карточкой сотрудника убрана',
    );
  }
  return lines;
}

/**
 * Журнал доступов: вход, пароли, роли пользователей, отключение и изменения самих ролей.
 * Финансовых данных здесь нет.
 */
export default function AccessLogPage() {
  const { can } = useAuth();
  const { label, directions } = useReferences();
  const describeRole = useDescribeRole();
  const { data: catalog } = useQuery({
    ...catalogQuery,
    enabled: can('roles.read'),
  });
  const directionName = (id: string) =>
    directions.find((direction) => direction.id === id)?.name ?? id;
  const describe = (event: AccessEventResponse) =>
    event.entityType === 'Role'
      ? describeRoleChanges(event.changes ?? {}, {
          catalog,
          direction: directionName,
        })
      : describeChanges(event, describeRole);
  const [userId, setUserId] = useState('');
  const { data: users = [] } = useQuery({
    ...usersQuery,
    enabled: can('users.manage'),
  });
  const events = useInfiniteQuery({
    queryKey: ['access-log', userId],
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        api.GET('/api/v1/access-log', {
          params: { query: { userId: userId || undefined, after: pageParam } },
          signal,
        }),
      ),
    initialPageParam: undefined as string | undefined,
    // Новые события сверху: следующая страница — более старые
    getNextPageParam: (last) => last.meta.nextAfter ?? undefined,
  });

  const items = events.data?.pages.flatMap((page) => page.items) ?? [];

  const columns: Column<AccessEventResponse>[] = [
    {
      key: 'occurredAt',
      header: 'Когда',
      render: (event) => formatDateTime(event.occurredAt),
    },
    {
      key: 'user',
      header: 'Учётная запись или роль',
      render: (event) =>
        event.role
          ? `Роль «${event.role.name ?? event.role.id}»`
          : (event.user?.fullName ?? event.user?.id ?? '—'),
    },
    {
      key: 'action',
      header: 'Событие',
      render: (event) => (
        <>
          {label('auditAction', event.action)}
          {describe(event).map((line) => (
            <div className="muted-line" key={line}>
              {line}
            </div>
          ))}
          {event.reason && (
            <div className="muted-line">Основание: {event.reason}</div>
          )}
        </>
      ),
    },
    {
      key: 'actor',
      header: 'Кто сделал',
      render: (event) =>
        event.actor ? (event.actor.fullName ?? event.actor.id) : 'Система',
    },
    { key: 'ip', header: 'IP', render: (event) => event.ip ?? '—' },
  ];

  return (
    <div>
      {users.length > 0 && (
        <FilterBar
          onReset={
            userId
              ? () => {
                  setUserId('');
                }
              : undefined
          }
        >
          <Select
            aria-label="Пользователь"
            value={userId}
            onChange={setUserId}
            options={[
              { value: '', label: 'Все пользователи' },
              ...users.map(({ id, fullName }) => ({
                value: id,
                label: fullName,
              })),
            ]}
          />
        </FilterBar>
      )}

      <ErrorBanner error={events.error} />

      <DataTable
        label="Журнал доступов"
        columns={columns}
        rows={items}
        rowKey={(event) => event.id}
        loading={events.isPending}
        empty={<EmptyState title="Событий пока нет" />}
        footer={
          events.hasNextPage && (
            <div className="load-more">
              <Button
                variant="secondary"
                loading={events.isFetchingNextPage}
                onClick={() => void events.fetchNextPage()}
              >
                {events.isFetchingNextPage
                  ? 'Загрузка…'
                  : 'Показать более старые'}
              </Button>
            </div>
          )
        }
      />
    </div>
  );
}
