import { isAccessDenied } from '../../shared/api/errors';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  CapacityNormResponse,
  EmployeeResponse,
} from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { DataTable, RowActions, type Column } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { ErrorBanner, ProtectedError } from '../../shared/ui/QueryState';
import { NotSet, OrNotSet, periodText } from '../../shared/ui/Versions';
import { useAuth } from '../auth/AuthContext';
import { specializationsQuery } from '../employees/api';
import { DirectionLabel } from '../references/DirectionLabel';
import { useReferences } from '../references/ReferencesContext';
import { normsApi } from './api';
import { applicableRows, normSource, type ApplicableRow } from './applicable';
import { measureText, NormTarget, periodLabel } from './format';

type Resolved = ApplicableRow & {
  norm: CapacityNormResponse | null | undefined;
};

/**
 * Применимые нормативы сотрудника на дату (ТЗ №3 §5.2): значение и источник
 * выбирает backend, здесь — только перечень специализаций, направлений и
 * показателей, по которым есть личные или базовые нормативы.
 */
export function ApplicableNorms({
  employee,
  onHistory,
  onOverride,
}: {
  employee: EmployeeResponse;
  onHistory: (norm: CapacityNormResponse) => void;
  /** Есть, если можно задать личный норматив */
  onOverride?: (
    row: ApplicableRow,
    current: CapacityNormResponse | null,
  ) => void;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const [date, setDate] = useState(today);
  const specializations = useQuery({
    ...specializationsQuery,
    enabled: can('employees.read'),
  });
  const blocked = !employee.isActive
    ? 'Профиль в архиве: нормативы к нему не применяются.'
    : !employee.isProjectPerformer
      ? 'Нормативы применяются только к проектным исполнителям.'
      : !employee.specializations.length || !employee.directions.length
        ? 'Нужны специализация и направление сотрудника.'
        : null;

  const candidates = useQueries({
    queries: [
      {
        queryKey: [...normsApi.key, 'on-date', 'personal', employee.id, date],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          normsApi.onDate(
            { kind: 'PERSONAL', employeeId: employee.id, date },
            signal,
          ),
        enabled: !blocked,
      },
      ...employee.specializations.map(({ id }) => ({
        queryKey: [...normsApi.key, 'on-date', 'base', id, date],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          normsApi.onDate({ kind: 'BASE', specializationId: id, date }, signal),
        enabled: !blocked,
      })),
    ],
  });
  const fits = (specializationId: string, directionId: string) => {
    const own =
      specializations.data?.find(({ id }) => id === specializationId)
        ?.directionIds ?? [];
    return own.length === 0 || own.includes(directionId);
  };
  const rows = applicableRows(
    employee,
    candidates.flatMap(({ data }) => data ?? []),
    fits,
  );
  const resolved = useQueries({
    queries: rows.map((row) => ({
      queryKey: [...normsApi.key, 'applicable', employee.id, row.key, date],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        normsApi.applicable(
          {
            employeeId: employee.id,
            specializationId: row.specialization.id,
            directionId: row.direction.id,
            date,
            ...row.measure,
          },
          signal,
        ),
    })),
  });
  const table: Resolved[] = rows.map((row, index) => ({
    ...row,
    norm: resolved[index]?.data,
  }));
  const error =
    candidates.find((query) => query.error)?.error ??
    resolved.find((query) => query.error)?.error;

  const levelOf = (specializationId: string) =>
    employee.specializations.find(({ id }) => id === specializationId)?.level;
  const columns: Column<Resolved>[] = [
    {
      key: 'specialization',
      header: 'Специализация и направление',
      render: ({ specialization, direction }) => {
        const level = levelOf(specialization.id);
        return (
          <>
            {specialization.name}
            {level && ` · ${label('capacityLevel', level)}`}
            <div className="muted-line">
              <DirectionLabel direction={direction} />
            </div>
          </>
        );
      },
    },
    {
      key: 'measure',
      header: 'Показатель',
      render: ({ sample }) => (
        <>
          {measureText(sample, label)}
          <div className="muted-line">
            {label('capacityContext', sample.context)}
            {', '}
            <OrNotSet value={periodLabel(sample, label)} />
          </div>
        </>
      ),
    },
    {
      key: 'target',
      header: 'Значение',
      align: 'end',
      render: ({ norm }) =>
        norm === undefined ? (
          '…'
        ) : norm ? (
          <NormTarget norm={norm} />
        ) : (
          <NotSet />
        ),
    },
    {
      key: 'source',
      header: 'Источник',
      render: ({ norm }) =>
        norm ? (
          <>
            {normSource(norm)}
            <div className="muted-line">{periodText(norm)}</div>
            {norm.comment && <div className="muted-line">{norm.comment}</div>}
          </>
        ) : norm === null ? (
          'Подходящего норматива нет'
        ) : null,
    },
  ];

  return (
    <section className="card-section" aria-labelledby="norms-applicable">
      <div className="card-section-head">
        <h3 id="norms-applicable">Действующие нормативы</h3>
        <AsOfDate value={date} onChange={setDate} />
      </div>
      <p className="hint">
        Ориентиры для планирования, а не лимиты. Порядок выбора: личный по
        направлению, личный общий, базовый по направлению, общий базовый.
      </p>
      {blocked ? (
        <p className="muted-line">{blocked}</p>
      ) : (
        <>
          {isAccessDenied(error) ? (
            <ProtectedError error={error} />
          ) : (
            <>
              <ErrorBanner error={error} />
              <DataTable
                label="Применимые нормативы"
                columns={columns}
                rows={table}
                rowKey={({ key }) => key}
                actions={(row) => (
                  <RowActions
                    actions={[
                      ...(row.norm
                        ? [
                            {
                              label: 'История',
                              onClick: () => {
                                if (row.norm) onHistory(row.norm);
                              },
                            },
                          ]
                        : []),
                      ...(onOverride
                        ? [
                            {
                              label: 'Переопределить',
                              onClick: () => {
                                onOverride(row, row.norm ?? null);
                              },
                            },
                          ]
                        : []),
                    ]}
                  />
                )}
                loading={candidates.some((query) => query.isPending)}
                empty={
                  <EmptyState
                    title="Нормативов на эту дату нет"
                    description="Ни личных, ни базовых нормативов для специализаций сотрудника не задано."
                  />
                }
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
