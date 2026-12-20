import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  WorkloadItemResponse,
  WorkloadProjectResponse,
} from '../../shared/api/schema';
import { formatDate, formatQuantity, today } from '../../shared/lib/format';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { NotSet } from '../../shared/ui/Versions';
import { Section } from '../projects/card/Section';
import { useReferences } from '../references/ReferencesContext';
import { employeeWorkloadKey, workloadApi, type WorkloadNorm } from './api';
import { NormBadge, normBounds } from './NormBadge';
import { useSpecializationName } from './useSpecializationName';

const quantity = (value: string | null | undefined) =>
  value ? formatQuantity(value) : <NotSet />;
const percent = (value: string | null | undefined) =>
  value ? `${formatQuantity(value)}%` : <NotSet />;

function ProjectItems({ project }: { project: WorkloadProjectResponse }) {
  const { workUnits } = useReferences();
  const unit = (id: string | null) =>
    workUnits.find((u) => u.id === id)?.name ?? '';
  const columns: Column<WorkloadItemResponse>[] = [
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
      key: 'plan',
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
      key: 'percent',
      header: 'Выполнено',
      align: 'end',
      render: (r) => percent(r.completionPercent),
    },
  ];
  return (
    <DataTable
      label={`Объёмы: ${project.projectName}`}
      columns={columns}
      rows={project.items}
      rowKey={(row) => `${row.assignmentId}-${row.scopeItemId}`}
      loading={false}
      empty={<EmptyState title="Объём не распределён" />}
    />
  );
}

/**
 * Загрузка сотрудника на дату (ТЗ §8): проекты с периодом и персональным планом, факт
 * и остаток по каждой единице отдельно — разные единицы не суммируются — и нормативы.
 * Ставок, сумм и маржи здесь нет.
 */
export function EmployeeWorkloadTab({ employeeId }: { employeeId: string }) {
  const { workUnits } = useReferences();
  const specialization = useSpecializationName();
  const [date, setDate] = useState(today());
  const query = useQuery({
    queryKey: employeeWorkloadKey(employeeId, date),
    queryFn: ({ signal }) => workloadApi.employee(employeeId, date, signal),
  });
  const unit = (id: string | null) =>
    workUnits.find((u) => u.id === id)?.name ?? '—';
  const data = query.data;
  const normColumns = (units: boolean): Column<WorkloadNorm>[] => [
    units
      ? { key: 'unit', header: 'Единица', render: (n) => unit(n.workUnitId) }
      : {
          key: 'spec',
          header: 'Специализация',
          render: (n) => specialization(n.specializationId) || '—',
        },
    ...(units
      ? [
          {
            key: 'planned',
            header: 'План',
            align: 'end' as const,
            render: (n: WorkloadNorm) => quantity(n.planned),
          },
          {
            key: 'accepted',
            header: 'Принято',
            align: 'end' as const,
            render: (n: WorkloadNorm) => quantity(n.accepted),
          },
          {
            key: 'percent',
            header: 'Выполнено',
            align: 'end' as const,
            render: (n: WorkloadNorm) => percent(n.completionPercent),
          },
        ]
      : [
          {
            key: 'actual',
            header: 'Проектов',
            align: 'end' as const,
            render: (n: WorkloadNorm) => quantity(n.actual),
          },
        ]),
    {
      key: 'norm',
      header: 'Норматив',
      align: 'end',
      render: (n) => normBounds(n.norm),
    },
    {
      key: 'status',
      header: 'Сравнение',
      render: (n) => <NormBadge status={n.status} />,
    },
  ];

  return (
    <section className="card-section">
      <div className="filter-bar">
        <div className="filter-bar-fields">
          {data && (
            <span>
              Активных проектов: <strong>{data.activeProjects}</strong>{' '}
              <NormBadge status={data.status} />
            </span>
          )}
        </div>
        <div className="filter-bar-actions">
          <AsOfDate value={date} onChange={setDate} />
        </div>
      </div>
      <ErrorBanner error={query.error} />
      {query.isPending ? (
        <Loading />
      ) : data ? (
        <>
          <Section id="workload-norms" title="Проекты одновременно">
            <DataTable
              label="Норматив проектов"
              columns={normColumns(false)}
              rows={data.norms}
              rowKey={(n) => `${n.specializationId ?? ''}-${n.directionId}`}
              loading={false}
              empty={<EmptyState title="Нормативов нет" />}
            />
          </Section>
          <Section id="workload-units" title="План по единицам">
            <DataTable
              label="План и факт по единицам"
              columns={normColumns(true)}
              rows={data.units}
              rowKey={(n) =>
                `${n.workUnitId ?? ''}-${n.directionId}-${n.specializationId ?? ''}`
              }
              loading={false}
              empty={<EmptyState title="Персонального плана нет" />}
            />
          </Section>
          {data.projects.length === 0 ? (
            <EmptyState title="Активных проектов на эту дату нет" />
          ) : (
            data.projects.map((project) => (
              <Section
                key={project.projectId}
                id={`workload-${project.projectId}`}
                title={project.projectName}
                action={
                  // Проект сотрудника виден по праву на загрузку, открыть можно не каждый
                  project.linked ? (
                    <Link to={`/projects/list/${project.projectId}?tab=scope`}>
                      {project.period
                        ? `Период ${formatDate(project.period.startsOn)} — ${formatDate(project.period.endsOn)}`
                        : 'Открыть проект'}
                    </Link>
                  ) : (
                    project.period &&
                    `Период ${formatDate(project.period.startsOn)} — ${formatDate(project.period.endsOn)}`
                  )
                }
              >
                <ProjectItems project={project} />
              </Section>
            ))
          )}
        </>
      ) : null}
    </section>
  );
}
