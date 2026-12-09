import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ClientResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatDateTime } from '../../shared/lib/format';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { CLIENTS_KEY, clientsApi, type ClientFilter } from './api';
import { ClientCard } from './ClientCard';
import { ClientModal } from './ClientModal';

function useColumns(): Column<ClientResponse>[] {
  const { label } = useReferences();
  return [
    {
      key: 'name',
      header: 'Клиент',
      render: (client) => (
        <>
          <strong>{client.name}</strong>
          {client.type && (
            <div className="muted-line">
              {[label('clientType', client.type), client.binIin]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </>
      ),
    },
    {
      key: 'contact',
      header: 'Основной контакт',
      render: ({ primaryContact }) =>
        primaryContact ? (
          <>
            {primaryContact.fullName}
            <div className="muted-line">
              {[primaryContact.phone, primaryContact.email]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </>
        ) : (
          '—'
        ),
    },
    {
      key: 'deals',
      header: 'Сделки',
      render: ({ deals, openDeals }) =>
        deals === undefined
          ? '—'
          : `${String(deals)}${openDeals ? ` (в работе ${String(openDeals)})` : ''}`,
    },
    {
      key: 'status',
      header: 'Статус',
      render: ({ isActive }) =>
        isActive === undefined ? (
          '—'
        ) : isActive ? (
          <StatusBadge tone="success">Активен</StatusBadge>
        ) : (
          <StatusBadge tone="warning">Архив</StatusBadge>
        ),
    },
    {
      key: 'updated',
      header: 'Обновлён',
      render: ({ updatedAt }) => (updatedAt ? formatDateTime(updatedAt) : '—'),
    },
  ];
}

/** Раздел «Клиенты»: реестр с поиском и карточкой клиента. Карточка открывается по ?client=. */
export default function ClientsPage() {
  const { can } = useAuth();
  const canWrite = can('client.write');
  const [params, setParams] = useSearchParams();
  const openId = params.get('client');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [editing, setEditing] = useState<ClientResponse | null | 'new'>(null);

  const filter: ClientFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...CLIENTS_KEY, 'list', filter],
    (page, signal) => clientsApi.list(filter, page, signal),
  );
  const columns = useColumns();

  const open = (id: string | null) => {
    setParams(id ? { client: id } : {});
  };

  function actionsFor(client: ClientResponse): RowAction[] {
    return [
      {
        label: 'Открыть',
        onClick: () => {
          open(client.id);
        },
      },
      canWrite &&
        client.version !== undefined && {
          label: 'Изменить',
          onClick: () => {
            setEditing(client);
          },
        },
    ].filter((action) => action !== false);
  }

  const filtered = q !== '' || status !== 'active';

  return (
    <div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                setQ('');
                setStatus('active');
              }
            : undefined
        }
        actions={
          canWrite && (
            <Button
              icon="plus"
              onClick={() => {
                setEditing('new');
              }}
            >
              Новый клиент
            </Button>
          )
        }
      >
        <SearchField label="Поиск по клиентам" value={q} onChange={setQ} />
        <StatusSelect value={status} onChange={setStatus} />
      </FilterBar>

      <ErrorBanner error={error} />

      <DataTable
        label="Клиенты"
        columns={columns}
        rows={items}
        rowKey={({ id }) => id}
        rowClassName={({ isActive }) =>
          isActive === false ? 'is-archived' : undefined
        }
        actions={(client) => <RowActions actions={actionsFor(client)} />}
        loading={isPending}
        empty={
          <EmptyState
            title="Клиенты не найдены"
            description={
              filtered
                ? 'Измените поиск или сбросьте фильтры.'
                : 'Клиенты появятся здесь после первой заявки.'
            }
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />

      {openId && editing === null && (
        <ClientCard
          clientId={openId}
          onEdit={setEditing}
          onClose={() => {
            open(null);
          }}
        />
      )}
      {editing !== null && (
        <ClientModal
          client={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
