import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatDate } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import { FilterBar, FilterSelect } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { useReferences } from '../references/ReferencesContext';
import {
  BLOCKER_LABELS,
  PREPARATION_LABELS,
  PROLONGATIONS_KEY,
  STATE_LABELS,
  prolongationsApi,
  type Prolongation,
  type ProlongationFilter,
  type ProlongationState,
} from './api';
import { ProlongationModal } from './ProlongationModal';
import { ResultBadge } from './ResultBadge';

/**
 * Реестр пролонгаций (ТЗ «Пролонгация и аналитика» §6.1): проект, направление, период,
 * дата, ответственный, подготовка, просрочка и итог. Строки — только из видимых проектов.
 */
export default function ProlongationTab() {
  const { directionId } = useReferences();
  const [state, setState] = useState<ProlongationState | ''>('');
  const [responsible, setResponsible] = useState('');
  const [open, setOpen] = useState<string>();
  const filter: ProlongationFilter = {
    directionId,
    state: state || undefined,
    responsibleEmployeeId: responsible || undefined,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...PROLONGATIONS_KEY, 'list', filter],
    (page, signal) => prolongationsApi.list(filter, page, signal),
  );
  const responsibles = new Map(
    items.flatMap((i) =>
      i.responsible ? [[i.responsible.employeeId, i.responsible.fullName]] : [],
    ),
  );
  const columns: Column<Prolongation>[] = [
    {
      key: 'project',
      header: 'Проект',
      render: (item) => (
        <>
          <Link to={`/projects/list/${item.projectId}`}>
            {item.projectName}
          </Link>
          <div className="muted-line">{item.directionName}</div>
        </>
      ),
    },
    {
      key: 'period',
      header: 'Период',
      render: (item) =>
        `№${item.seqNo}: ${formatDate(item.startsOn)} — ${formatDate(item.endsOn)}`,
    },
    {
      key: 'dueOn',
      header: 'Дата пролонгации',
      render: (item) => (
        <>
          {formatDate(item.dueOn)}
          <div className="muted-line">задача с {formatDate(item.taskFrom)}</div>
        </>
      ),
    },
    {
      key: 'responsible',
      header: 'Ответственный',
      render: (item) =>
        item.blocker ? (
          <StatusBadge tone="warning">
            {BLOCKER_LABELS[item.blocker] ?? item.blocker}
          </StatusBadge>
        ) : (
          (item.responsible?.fullName ?? '—')
        ),
    },
    {
      key: 'preparation',
      header: 'Подготовка',
      render: (item) =>
        PREPARATION_LABELS[item.preparation] ?? item.preparation,
    },
    {
      key: 'result',
      header: 'Итог',
      render: (item) => <ResultBadge item={item} />,
    },
  ];
  const filtered = state !== '' || responsible !== '';
  return (
    <div>
      <FilterBar
        onReset={
          filtered
            ? () => {
                setState('');
                setResponsible('');
              }
            : undefined
        }
      >
        <FilterSelect
          label="Состояние"
          value={state}
          onChange={(value) => {
            setState(value as ProlongationState | '');
          }}
          any="Все состояния"
          options={Object.entries(STATE_LABELS).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        <FilterSelect
          label="Ответственный"
          value={responsible}
          onChange={setResponsible}
          any="Все ответственные"
          options={[...responsibles].map(([value, label]) => ({
            value,
            label,
          }))}
        />
      </FilterBar>
      <ErrorBanner error={error} />
      <DataTable
        label="Пролонгации"
        columns={columns}
        rows={items}
        rowKey={({ periodId }) => periodId}
        actions={(item) => (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setOpen(item.periodId);
            }}
          >
            Открыть
          </Button>
        )}
        loading={isPending}
        empty={
          <EmptyState
            title="Пролонгаций нет"
            description={
              filtered
                ? 'Измените или сбросьте фильтры.'
                : 'Периоды появляются после запуска проекта по договору.'
            }
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
      {open && (
        <ProlongationModal
          periodId={open}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      )}
    </div>
  );
}
