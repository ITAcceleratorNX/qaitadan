import { useQuery } from '@tanstack/react-query';
import { formatQuantity } from '../../../shared/lib/format';
import { DataTable, type Column } from '../../../shared/ui/DataTable';
import { EmptyState } from '../../../shared/ui/Feedback';
import { ErrorBanner } from '../../../shared/ui/QueryState';
import { NotSet } from '../../../shared/ui/Versions';
import { useReferences } from '../../references/ReferencesContext';
import { Section } from '../card/Section';
import { projectVolumesQuery, type VolumeRow } from '../volumes';

const quantity = (value: string | null) =>
  value ? formatQuantity(value) : <NotSet />;
const percent = (value: string | null) =>
  value ? `${formatQuantity(value)}%` : <NotSet />;

/**
 * Персональные планы периода (ADR-28 D2): распределено, принято, в работе
 * (резерв открытых задач), остаток к выполнению и свободно для новых задач. Исполнитель
 * видит только свои строки — это решает сервер.
 */
export function AssignmentVolumes({
  projectId,
  periodId,
}: {
  projectId: string;
  /** Без периода — последний */
  periodId?: string;
}) {
  const { workUnits } = useReferences();
  const query = useQuery(projectVolumesQuery(projectId, periodId));
  const unit = (id: string | null) =>
    workUnits.find((u) => u.id === id)?.name ?? '';
  const columns: Column<VolumeRow>[] = [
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
      key: 'share',
      header: 'Доля',
      align: 'end',
      render: (r) => percent(r.sharePercent),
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
      render: (r) => percent(r.completionPercent),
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
