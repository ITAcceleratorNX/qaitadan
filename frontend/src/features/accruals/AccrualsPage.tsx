import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney, today } from '../../shared/lib/format';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { DataTable, RowActions } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import {
  FilterBar,
  FilterSelect,
  SearchField,
} from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { useReferences } from '../references/ReferencesContext';
import { AccrualDetailsModal } from './AccrualDetailsModal';
import { AccrualExport } from './AccrualExport';
import { accrualsApi, type Accrual, type AccrualFilter } from './api';
import {
  AccrualAmount,
  AccrualStatus,
  formatMonth,
  monthOf,
  monthOptions,
} from './format';
import { MonthComparison } from './MonthComparison';
import { PeriodPanel } from './PeriodPanel';

type Filters = { kind: string; status: string; directionId: string };
const NO_FILTERS: Filters = { kind: '', status: '', directionId: '' };

/** Итог реестра по тем же фильтрам и области, что и список (ADR-29 D8). */
function RegistryTotals({ filter }: { filter: AccrualFilter }) {
  const { label } = useReferences();
  const totals = useQuery({
    ...SENSITIVE,
    queryKey: [...accrualsApi.key, 'totals', filter],
    queryFn: ({ signal }) => accrualsApi.totals(filter, signal),
  });
  if (!totals.data || totals.data.count === 0) return null;
  return (
    <p className="hint" aria-label="Итог по выбранным начислениям">
      Строк: {totals.data.count}.{' '}
      {totals.data.byStatus
        .map(
          (row) =>
            `${label('accrualStatus', row.status)}: ${formatMoney(row.amountKzt)}`,
        )
        .join(' · ')}
    </p>
  );
}

/**
 * Финансы → Начисления (ТЗ финансов §7): расчётный месяц, реестр с фильтрами и итогом,
 * детализация. Строки, суммы и область видимости — из API; действия — по правам.
 */
export default function AccrualsPage() {
  const { label, options, directions } = useReferences();
  const current = monthOf(today());
  // Месяц из ссылки (расшифровка проекта); дальше им управляет сам экран
  const [params] = useSearchParams();
  const linked = params.get('month');
  const [month, setMonth] = useState(
    monthOptions(current).find((o) => o.value === linked)?.value ?? current,
  );
  const [filters, setFilters] = useState(NO_FILTERS);
  const [q, setQ] = useState('');
  const search = useDebouncedValue(q.trim());
  const [baseMonth, setBaseMonth] = useState('');
  const [opened, setOpened] = useState<string>();
  const filter = useMemo(
    () => ({
      accrualMonth: month,
      ...(search ? { q: search } : {}),
      ...(filters.directionId ? { directionId: filters.directionId } : {}),
      ...(filters.kind ? { kind: filters.kind as Accrual['kind'] } : {}),
      ...(filters.status
        ? { status: filters.status as Accrual['status'] }
        : {}),
    }),
    [month, filters, search],
  ) satisfies AccrualFilter;
  const list = usePagedQuery(
    [...accrualsApi.key, 'list', filter],
    (page, signal) => accrualsApi.list(filter, page, signal),
    { sensitive: true },
  );
  const changed =
    filters.kind !== '' ||
    filters.status !== '' ||
    filters.directionId !== '' ||
    q !== '';

  return (
    <div>
      <div className="filter-bar">
        <Select
          aria-label="Месяц"
          value={month}
          onChange={setMonth}
          options={monthOptions(current)}
        />
        <Select
          aria-label="Сравнить с месяцем"
          value={baseMonth}
          onChange={setBaseMonth}
          options={[
            { value: '', label: 'Без сравнения' },
            ...monthOptions(current)
              .filter((option) => option.value !== month)
              .map((option) => ({
                ...option,
                label: `Сравнить с: ${option.label}`,
              })),
          ]}
        />
        <AccrualExport filter={filter} />
      </div>
      <PeriodPanel month={month} />

      <FilterBar
        onReset={
          changed
            ? () => {
                setFilters(NO_FILTERS);
                setQ('');
              }
            : undefined
        }
      >
        <SearchField
          label="Поиск по сотруднику или проекту"
          value={q}
          onChange={setQ}
        />
        {directions.length > 1 && (
          <FilterSelect
            label="Направление"
            any="Все направления"
            value={filters.directionId}
            onChange={(directionId) => {
              setFilters({ ...filters, directionId });
            }}
            options={directions.map((direction) => ({
              value: direction.id,
              label: direction.name,
            }))}
          />
        )}
        <FilterSelect
          label="Вид начисления"
          any="Все виды"
          value={filters.kind}
          onChange={(kind) => {
            setFilters({ ...filters, kind });
          }}
          options={options('accrualKind')}
        />
        <FilterSelect
          label="Статус"
          any="Все статусы"
          value={filters.status}
          onChange={(status) => {
            setFilters({ ...filters, status });
          }}
          options={options('accrualStatus')}
        />
      </FilterBar>
      <RegistryTotals filter={filter} />
      {baseMonth && <MonthComparison filter={filter} baseMonth={baseMonth} />}
      <ProtectedError error={list.error} />
      {!list.error && (
        <DataTable
          label="Начисления"
          rows={list.items}
          rowKey={(row) => row.id}
          loading={list.isPending}
          empty={
            <EmptyState
              title={`За ${formatMonth(month)} начислений нет`}
              description="Сдельные строки появляются при приёмке задач, оклады и ставки — после расчёта месяца."
            />
          }
          columns={[
            {
              key: 'employee',
              header: 'Сотрудник',
              render: (row) => row.employeeName,
            },
            {
              key: 'project',
              header: 'Проект',
              render: (row) => row.projectName ?? '—',
            },
            {
              key: 'kind',
              header: 'Вид',
              render: (row) => label('accrualKind', row.kind),
            },
            {
              key: 'status',
              header: 'Статус',
              render: (row) => <AccrualStatus status={row.status} />,
            },
            {
              key: 'amount',
              header: 'Сумма',
              align: 'end',
              render: (row) => <AccrualAmount accrual={row} />,
            },
          ]}
          actions={(row) => (
            <RowActions
              actions={[
                {
                  label: 'Подробнее',
                  onClick: () => {
                    setOpened(row.id);
                  },
                },
              ]}
            />
          )}
          footer={
            <LoadMore
              shown={list.items.length}
              total={list.total}
              onClick={list.loadMore}
            />
          }
        />
      )}
      {opened && (
        <AccrualDetailsModal
          id={opened}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
    </div>
  );
}
