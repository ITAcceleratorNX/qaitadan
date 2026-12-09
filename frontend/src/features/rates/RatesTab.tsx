import { isAccessDenied } from '../../shared/api/errors';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { RoleRateCardResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { today } from '../../shared/lib/format';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { Button } from '../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import {
  FilterBar,
  FilterSelect,
  SearchField,
} from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner, ProtectedError } from '../../shared/ui/QueryState';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { periodText, VersionBadge } from '../../shared/ui/Versions';
import { useAuth } from '../auth/AuthContext';
import { specializationsQuery } from '../employees/api';
import { DirectionLabel } from '../references/DirectionLabel';
import { useReferences } from '../references/ReferencesContext';
import { ratesApi, type RateFilter } from './api';
import { RateAmounts } from './format';
import { RateActiveModal, RateHistoryModal } from './RateDialogs';
import { RateModal, RateVersionModal } from './RateModal';

type Dialog =
  | { kind: 'create' }
  | { kind: 'version' | 'history' | 'active'; card: RoleRateCardResponse };

/**
 * Справочники → Ставки (ТЗ №3 §4, §6.1): базовые ставки специализаций.
 * Это внутренние ставки — клиентские цены услуг здесь не показываются.
 */
export default function RatesTab() {
  const { can } = useAuth();
  const { directionId, label } = useReferences();
  const canWrite = can('base_rates.write');
  const specializations = useQuery({
    ...specializationsQuery,
    enabled: can('employees.read'),
  });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [specializationId, setSpecializationId] = useState('');
  const [date, setDate] = useState('');
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => {
    setDialog(undefined);
  };

  const filter: RateFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status,
    directionId,
    specializationId: specializationId || undefined,
    date: date || undefined,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...ratesApi.key, 'list', filter],
    (page, signal) => ratesApi.list(filter, page, signal),
    { sensitive: true },
  );

  function actionsFor(card: RoleRateCardResponse): RowAction[] {
    const open = (kind: 'version' | 'history' | 'active') => () => {
      setDialog({ kind, card });
    };
    return [
      { label: 'История', onClick: open('history') },
      ...(canWrite && card.isActive && card.specialization
        ? [{ label: 'Новая версия', onClick: open('version') }]
        : []),
      ...(canWrite
        ? [
            {
              label: card.isActive ? 'В архив' : 'Восстановить',
              onClick: open('active'),
            },
          ]
        : []),
    ];
  }

  const columns: Column<RoleRateCardResponse>[] = [
    {
      key: 'specialization',
      header: 'Специализация',
      render: (card) =>
        card.specialization?.name ?? card.projectRole?.name ?? 'Не задано',
    },
    {
      key: 'direction',
      header: 'Направление',
      render: ({ direction }) =>
        direction ? <DirectionLabel direction={direction} /> : 'Все',
    },
    {
      key: 'scheme',
      header: 'Схема',
      render: ({ scheme }) => label('paymentScheme', scheme),
    },
    {
      key: 'amounts',
      header: 'Суммы, KZT',
      render: (card) => <RateAmounts card={card} />,
    },
    {
      key: 'period',
      header: 'Действует',
      render: (card) => (
        <>
          {periodText(card)}{' '}
          {card.isActive ? (
            <VersionBadge period={card} on={date || undefined} />
          ) : (
            <StatusBadge>Архив</StatusBadge>
          )}
        </>
      ),
    },
  ];

  const filtered =
    q !== '' || status !== 'active' || specializationId !== '' || date !== '';

  return (
    <div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                [setQ, setSpecializationId, setDate].forEach((reset) => {
                  reset('');
                });
                setStatus('active');
              }
            : undefined
        }
        actions={
          canWrite && (
            <Button
              icon="plus"
              onClick={() => {
                setDialog({ kind: 'create' });
              }}
            >
              Добавить ставку
            </Button>
          )
        }
      >
        <SearchField label="Поиск по ставкам" value={q} onChange={setQ} />
        <FilterSelect
          label="Специализация"
          value={specializationId}
          onChange={setSpecializationId}
          any="Все специализации"
          options={(specializations.data ?? []).map(
            ({ id, name, isActive }) => ({
              value: id,
              label: isActive ? name : `${name} (архив)`,
            }),
          )}
        />
        <StatusSelect value={status} onChange={setStatus} />
        {date ? (
          <AsOfDate value={date} onChange={setDate} />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDate(today());
            }}
          >
            Действующие на дату
          </Button>
        )}
      </FilterBar>

      {isAccessDenied(error) ? (
        <ProtectedError error={error} />
      ) : (
        <>
          <ErrorBanner error={error} />

          <DataTable
            label="Базовые ставки"
            columns={columns}
            rows={items}
            rowKey={({ id }) => id}
            rowClassName={({ isActive }) =>
              isActive ? undefined : 'is-archived'
            }
            actions={(card) => <RowActions actions={actionsFor(card)} />}
            loading={isPending}
            empty={
              <EmptyState
                title="Ставок не найдено"
                description={
                  filtered ? 'Измените поиск или сбросьте фильтры.' : undefined
                }
              />
            }
          />
        </>
      )}
      <LoadMore shown={items.length} total={total} onClick={loadMore} />

      {dialog?.kind === 'create' && <RateModal onClose={close} />}
      {dialog?.kind === 'version' && (
        <RateVersionModal card={dialog.card} onClose={close} />
      )}
      {dialog?.kind === 'history' && (
        <RateHistoryModal card={dialog.card} onClose={close} />
      )}
      {dialog?.kind === 'active' && (
        <RateActiveModal card={dialog.card} onClose={close} />
      )}
    </div>
  );
}
