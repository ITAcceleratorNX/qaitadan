import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ScopeItemResponse } from '../../../shared/api/schema';
import { formatMoney, formatQuantity } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { DataTable, type Column } from '../../../shared/ui/DataTable';
import { EmptyState } from '../../../shared/ui/Feedback';
import { ErrorBanner } from '../../../shared/ui/QueryState';
import { NotSet } from '../../../shared/ui/Versions';
import { useAuth } from '../../auth/AuthContext';
import { useReferences } from '../../references/ReferencesContext';
import type { Project } from '../api';
import { Section } from '../card/Section';
import { PeriodSelect, useProjectPeriod } from '../period';
import { isClosed } from '../statuses';
import { scopeKey, teamApi } from '../teamApi';
import { AllocationModal } from './AllocationModal';
import { AssignmentVolumes } from './AssignmentVolumes';

const quantity = (value: string | null | undefined) =>
  value ? formatQuantity(value) : <NotSet />;

/**
 * Объёмы выбранного периода, по умолчанию последнего (ТЗ проектов §5): план по договору, выполнено, распределено и
 * остаток. Исполнитель видит только свои позиции и без остатка; цены — только с правом.
 */
export function ScopeTab({ project }: { project: Project }) {
  const { can } = useAuth();
  const { workUnits } = useReferences();
  const [itemId, setItemId] = useState<string>();
  const periodId = useProjectPeriod();
  const scope = useQuery({
    queryKey: [...scopeKey(project.id), periodId ?? 'latest'],
    queryFn: ({ signal }) => teamApi.scopeItems(project.id, signal, periodId),
  });
  const items = scope.data ?? [];
  // Из свежего ответа: остаток в открытом диалоге не устаревает
  const item = items.find(({ id }) => id === itemId);
  const open = !isClosed(project) && project.version !== undefined;
  const manage = open && can('project.scope.assign');
  const lead =
    open &&
    !manage &&
    can('project.target.assign') &&
    project.rules?.teamAssignmentMode === 'TEAM_LEADS' &&
    Boolean(project.handedOverAt);
  const has = (key: keyof ScopeItemResponse) =>
    items.some((row) => row[key] !== undefined);
  const unit = (id: string | null) =>
    workUnits.find((u) => u.id === id)?.name ?? '';

  const columns: Column<ScopeItemResponse>[] = [
    {
      key: 'name',
      header: 'Позиция',
      render: (row) => (
        <>
          {row.name}
          {row.workUnitId && (
            <div className="muted-line">{unit(row.workUnitId)}</div>
          )}
        </>
      ),
    },
    {
      key: 'planned',
      header: 'По договору',
      align: 'end',
      render: (row) => quantity(row.plannedVolume),
    },
    {
      key: 'completed',
      header: 'Выполнено',
      align: 'end',
      render: (row) => quantity(row.completedVolume),
    },
    ...(has('allocatedVolume')
      ? [
          {
            key: 'allocated',
            header: 'Распределено',
            align: 'end' as const,
            render: (row: ScopeItemResponse) => quantity(row.allocatedVolume),
          },
          {
            key: 'unallocated',
            header: 'Остаток',
            align: 'end' as const,
            render: (row: ScopeItemResponse) => quantity(row.unallocatedVolume),
          },
        ]
      : []),
    ...(has('totalPrice')
      ? [
          {
            key: 'total',
            header: 'Сумма',
            align: 'end' as const,
            render: (row: ScopeItemResponse) =>
              row.totalPrice ? formatMoney(row.totalPrice) : <NotSet />,
          },
        ]
      : []),
  ];
  return (
    <>
      <Section
        id="project-scope"
        title="Объёмы периода"
        action={<PeriodSelect projectId={project.id} />}
      >
        <ErrorBanner error={scope.error} />
        <DataTable
          label="Объёмы"
          columns={columns}
          rows={items}
          rowKey={({ id }) => id}
          loading={scope.isPending}
          actions={
            manage || lead
              ? (row) =>
                  row.plannedVolume && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setItemId(row.id);
                      }}
                    >
                      Распределить
                    </Button>
                  )
              : undefined
          }
          empty={<EmptyState title="Позиций нет" />}
        />
        {item && (
          <AllocationModal
            project={project}
            item={item}
            periodId={periodId}
            target={lead}
            onClose={() => {
              setItemId(undefined);
            }}
          />
        )}
      </Section>
      <AssignmentVolumes projectId={project.id} periodId={periodId} />
    </>
  );
}
