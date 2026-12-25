import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatQuantity, today } from '../../shared/lib/format';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import type { WorkloadSummaryResponse } from '../../shared/api/schema';
import { ReadinessBadge } from '../projects/team/PayrollCell';
import { useReferences } from '../references/ReferencesContext';
import { workloadApi, workloadKey, type WorkloadFilter } from './api';
import { NormBadge, normBounds } from './NormBadge';
import { useSpecializationName } from './useSpecializationName';

/**
 * «Команда › Загрузка» (ADR-28 D5): сколько проектов у исполнителя одновременно и как это
 * соотносится с нормативом его специализации. Пометка «К расчёту» говорит только, хватает
 * ли данных: без ставок, сумм и маржи.
 */
export default function WorkloadTab() {
  const { directionId } = useReferences();
  const specialization = useSpecializationName();
  const [q, setQ] = useState('');
  const [date, setDate] = useState(today());
  const [onlyUnclear, setOnlyUnclear] = useState(false);
  const filter: WorkloadFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    directionId,
    date,
    ...(onlyUnclear && { needsClarification: true }),
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    workloadKey(filter),
    (page, signal) => workloadApi.list(filter, page, signal),
  );
  const columns: Column<WorkloadSummaryResponse>[] = [
    {
      key: 'employee',
      header: 'Сотрудник',
      render: (row) => (
        <Link to={`/team/employees/${row.employeeId}?tab=workload`}>
          {row.fullName}
        </Link>
      ),
    },
    {
      key: 'projects',
      header: 'Активных проектов',
      align: 'end',
      render: (row) => row.activeProjects,
    },
    {
      key: 'norms',
      header: 'Норматив проектов',
      render: (row) =>
        row.norms.length === 0
          ? '—'
          : row.norms.map((norm) => (
              <div key={`${norm.specializationId ?? ''}-${norm.directionId}`}>
                {specialization(norm.specializationId)} {normBounds(norm.norm)}
                {norm.actual !== undefined &&
                  ` · сейчас ${formatQuantity(norm.actual)}`}{' '}
                <NormBadge status={norm.status} />
              </div>
            )),
    },
    {
      key: 'status',
      header: 'Итог',
      render: (row) => <NormBadge status={row.status} />,
    },
    {
      key: 'payroll',
      header: 'К расчёту',
      render: (row) =>
        row.payrollReadiness ? (
          <ReadinessBadge readiness={row.payrollReadiness} />
        ) : (
          '—'
        ),
    },
  ];
  return (
    <div>
      <FilterBar
        onReset={
          q !== '' || onlyUnclear
            ? () => {
                setQ('');
                setOnlyUnclear(false);
              }
            : undefined
        }
        actions={<AsOfDate value={date} onChange={setDate} />}
      >
        <SearchField label="Поиск по сотрудникам" value={q} onChange={setQ} />
        <label className="check-line">
          <input
            type="checkbox"
            checked={onlyUnclear}
            onChange={(event) => {
              setOnlyUnclear(event.target.checked);
            }}
          />
          Требует уточнения
        </label>
      </FilterBar>
      <ErrorBanner error={error} />
      <DataTable
        label="Загрузка"
        columns={columns}
        rows={items}
        rowKey={({ employeeId }) => employeeId}
        loading={isPending}
        empty={
          <EmptyState
            title={onlyUnclear ? 'Уточнять нечего' : 'Исполнителей нет'}
            description={
              onlyUnclear
                ? 'У всех исполнителей данные для расчёта заполнены.'
                : 'Здесь видны исполнители проектов в вашей области доступа.'
            }
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
    </div>
  );
}
