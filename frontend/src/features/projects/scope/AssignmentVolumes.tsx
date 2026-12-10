import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '../../../shared/api/client';
import type { ProjectVolumeResponse } from '../../../shared/api/schema';
import { formatQuantity } from '../../../shared/lib/format';
import { DataTable, type Column } from '../../../shared/ui/DataTable';
import { EmptyState } from '../../../shared/ui/Feedback';
import { ErrorBanner } from '../../../shared/ui/QueryState';
import { NotSet } from '../../../shared/ui/Versions';
import { useReferences } from '../../references/ReferencesContext';
import { PROJECTS_KEY } from '../api';
import { Section } from '../card/Section';

/**
 * Ключ объёмов по исполнителям — внутри ключей проектов: его сбрасывают и распределение,
 * и задачник после постановки, отмены и приёмки.
 */
export const PROJECT_VOLUMES_KEY = [...PROJECTS_KEY, 'volumes'] as const;
export const projectVolumesKey = (projectId: string) =>
  [...PROJECT_VOLUMES_KEY, projectId] as const;

const quantity = (value: string | null) =>
  value ? formatQuantity(value) : <NotSet />;

/**
 * Персональные планы последнего периода (ADR-28 D2): распределено, принято, в работе
 * (резерв открытых задач), остаток к выполнению и свободно для новых задач. Исполнитель
 * видит только свои строки — это решает сервер.
 */
export function AssignmentVolumes({ projectId }: { projectId: string }) {
  const { workUnits } = useReferences();
  const query = useQuery({
    queryKey: projectVolumesKey(projectId),
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/api/v1/projects/{id}/volumes', {
          params: { path: { id: projectId } },
          signal,
        }),
      ),
  });
  const unit = (id: string | null) =>
    workUnits.find((u) => u.id === id)?.name ?? '';
  const columns: Column<ProjectVolumeResponse>[] = [
    {
      key: 'employee',
      header: 'Исполнитель',
      render: (row) => (
        <>
          {row.employeeName}
          {!row.active && <div className="muted-line">снят с проекта</div>}
        </>
      ),
    },
    {
      key: 'item',
      header: 'Позиция',
      render: (row) => (
        <>
          {row.itemName}
          <div className="muted-line">{unit(row.workUnitId)}</div>
        </>
      ),
    },
    {
      key: 'allocated',
      header: 'План',
      align: 'end',
      render: (r) => quantity(r.allocated),
    },
    {
      key: 'accepted',
      header: 'Принято',
      align: 'end',
      render: (r) => quantity(r.accepted),
    },
    {
      key: 'reserved',
      header: 'В работе',
      align: 'end',
      render: (r) => quantity(r.reserved),
    },
    {
      key: 'rest',
      header: 'Остаток',
      align: 'end',
      render: (r) => quantity(r.executionRemainder),
    },
    {
      key: 'free',
      header: 'Свободно',
      align: 'end',
      render: (r) => quantity(r.available),
    },
    {
      key: 'percent',
      header: 'Выполнено',
      align: 'end',
      render: (r) =>
        r.completionPercent ? (
          `${formatQuantity(r.completionPercent)}%`
        ) : (
          <NotSet />
        ),
    },
  ];
  return (
    <Section id="project-assignment-volumes" title="По исполнителям">
      <ErrorBanner error={query.error} />
      <DataTable
        label="Объёмы по исполнителям"
        columns={columns}
        rows={query.data ?? []}
        rowKey={(row) => `${row.assignmentId}-${row.scopeItemId}`}
        loading={query.isPending}
        empty={<EmptyState title="Объём ещё не распределён" />}
      />
    </Section>
  );
}
