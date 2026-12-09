import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { CapacityNormResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { today } from '../../shared/lib/format';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import {
  DataTable,
  RowActions,
  type RowAction,
} from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { specializationsQuery } from '../employees/api';
import { useReferences } from '../references/ReferencesContext';
import { normsApi, type NormFilter } from './api';
import { FilterSelect, normColumns } from './NormColumns';
import { subjectText } from './format';
import { NormHistoryModal } from './NormHistoryModal';
import { NormModal } from './NormModal';
import { NormVersionModal } from './NormVersionModal';

type Dialog =
  | { kind: 'create' }
  | { kind: 'version' | 'history'; norm: CapacityNormResponse };

/**
 * Справочники → Нормативы (ТЗ №3 §4, §4.2): общие ориентиры загрузки по
 * специализациям. Фактическая загрузка здесь не считается.
 */
export default function NormsTab() {
  const { can } = useAuth();
  const { directionId, label, options } = useReferences();
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = can('references.write');
  const specializations = useQuery({
    ...specializationsQuery,
    enabled: can('employees.read'),
  });

  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [specializationId, setSpecializationId] = useState('');
  const [context, setContext] = useState('');
  const [metric, setMetric] = useState('');
  /** Пусто — все версии, иначе только действующие в этот день */
  const [date, setDate] = useState('');
  const [dialog, setDialog] = useState<Dialog>();

  const filter: NormFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status,
    directionId,
    specializationId: specializationId || undefined,
    context: (context || undefined) as NormFilter['context'],
    metric: (metric || undefined) as NormFilter['metric'],
    date: date || undefined,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...normsApi.key, 'list', filter],
    (page, signal) => normsApi.list(filter, page, signal),
  );
  const move = useMutation({
    mutationFn: ({
      norm,
      isActive,
    }: {
      norm: CapacityNormResponse;
      isActive: boolean;
    }) => normsApi.setActive(norm.id, isActive),
    onSuccess: (_, { isActive }) => {
      toast.success(
        isActive ? 'Норматив восстановлен' : 'Норматив перенесён в архив',
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: normsApi.key }),
  });

  async function changeActive(norm: CapacityNormResponse) {
    const confirmed =
      !norm.isActive ||
      (await confirm({
        title: 'Перенести норматив в архив?',
        message: `${subjectText(norm)}: версия перестанет применяться. История сохранится.`,
        confirmLabel: 'В архив',
      }));
    if (confirmed) move.mutate({ norm, isActive: !norm.isActive });
  }

  function actionsFor(norm: CapacityNormResponse): RowAction[] {
    return [
      {
        label: 'История',
        onClick: () => {
          setDialog({ kind: 'history', norm });
        },
      },
      ...(canWrite
        ? [
            ...(norm.isActive
              ? [
                  {
                    label: 'Новая версия',
                    onClick: () => {
                      setDialog({ kind: 'version', norm });
                    },
                  },
                ]
              : []),
            {
              label: norm.isActive ? 'В архив' : 'Восстановить',
              onClick: () => void changeActive(norm),
            },
          ]
        : []),
    ];
  }

  const columns = normColumns(label, date || undefined);

  const filtered =
    q !== '' ||
    status !== 'active' ||
    specializationId !== '' ||
    context !== '' ||
    metric !== '' ||
    date !== '';

  return (
    <div>
      <p className="hint">
        Нормативы — ориентиры для планирования, а не лимиты. Личные нормативы
        сотрудника — в его карточке.
      </p>
      <FilterBar
        onReset={
          filtered
            ? () => {
                [
                  setQ,
                  setSpecializationId,
                  setContext,
                  setMetric,
                  setDate,
                ].forEach((reset) => {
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
              Добавить норматив
            </Button>
          )
        }
      >
        <SearchField label="Поиск по нормативам" value={q} onChange={setQ} />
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
        <FilterSelect
          label="Контекст"
          value={context}
          onChange={setContext}
          any="Любой контекст"
          options={options('capacityContext')}
        />
        <FilterSelect
          label="Показатель"
          value={metric}
          onChange={setMetric}
          any="Все показатели"
          options={options('capacityMetric')}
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

      <ErrorBanner error={error ?? move.error} />

      <DataTable
        label="Нормативы"
        columns={columns}
        rows={items}
        rowKey={({ id }) => id}
        rowClassName={({ isActive }) => (isActive ? undefined : 'is-archived')}
        actions={(norm) => <RowActions actions={actionsFor(norm)} />}
        loading={isPending}
        empty={
          <EmptyState
            title="Нормативов не найдено"
            description={
              filtered ? 'Измените поиск или сбросьте фильтры.' : undefined
            }
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />

      {dialog?.kind === 'create' && (
        <NormModal
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {dialog?.kind === 'version' && (
        <NormVersionModal
          norm={dialog.norm}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {dialog?.kind === 'history' && (
        <NormHistoryModal
          norm={dialog.norm}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
    </div>
  );
}
