import { useQueries, useQuery } from '@tanstack/react-query';
import type {
  CapacityNormResponse,
  EmployeeResponse,
} from '../../shared/api/schema';
import { useAuth } from '../auth/AuthContext';
import { specializationsQuery } from '../employees/api';
import { normsApi } from './api';
import { applicableRows, type ApplicableRow } from './applicable';

/** undefined — ещё загружается, null — подходящего норматива нет */
export type ResolvedNorm = ApplicableRow & {
  norm: CapacityNormResponse | null | undefined;
};

function blockedReason(employee: EmployeeResponse) {
  if (!employee.isActive)
    return 'Профиль в архиве: нормативы к нему не применяются.';
  if (!employee.isProjectPerformer)
    return 'Нормативы применяются только к проектным исполнителям.';
  return !employee.specializations.length || !employee.directions.length
    ? 'Нужны специализация и направление сотрудника.'
    : null;
}

/**
 * Нормативы сотрудника на дату по каждой его специализации и направлению. Значение
 * и источник выбирает backend, здесь — только перечень показателей.
 */
export function useApplicableNorms(employee: EmployeeResponse, date: string) {
  const { can } = useAuth();
  const specializations = useQuery({
    ...specializationsQuery,
    enabled: can('employees.read'),
  });
  const blocked = blockedReason(employee);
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
  return {
    blocked,
    rows: rows.map((row, index): ResolvedNorm => ({
      ...row,
      norm: resolved[index]?.data,
    })),
    error:
      candidates.find((query) => query.error)?.error ??
      resolved.find((query) => query.error)?.error,
    isPending: candidates.some((query) => query.isPending),
  };
}
