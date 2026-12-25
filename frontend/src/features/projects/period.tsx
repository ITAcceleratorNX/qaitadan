import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api, unwrap } from '../../shared/api/client';
import { fetchAll } from '../../shared/api/page';
import { formatDate } from '../../shared/lib/format';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';
import { PROJECTS_KEY } from './api';

const PERIOD = 'period';

/** Раздел карточки проекта; период сохраняется, если его выбрали. */
export const projectLink = (
  projectId: string,
  tab: string,
  periodId?: string | null,
) =>
  `/projects/list/${projectId}?tab=${tab}${
    periodId ? `&${PERIOD}=${periodId}` : ''
  }`;

/** Адрес другой вкладки той же карточки: выбранный период остаётся. */
export const tabParams = (tab: string, current: URLSearchParams) => {
  const period = current.get(PERIOD);
  return {
    ...(tab !== 'main' && { tab }),
    ...(period && { [PERIOD]: period }),
  };
};

/** Договорный период из адреса; undefined — последний. */
export function useProjectPeriod() {
  const [params] = useSearchParams();
  return params.get(PERIOD) ?? undefined;
}

const periodsQuery = (projectId: string) => ({
  queryKey: [...PROJECTS_KEY, projectId, 'periods'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/projects/{id}/periods', {
          params: { path: { id: projectId }, query: page },
          signal,
        }),
      ),
    ),
});

/** Выбор договорного периода; у проекта с одним периодом выбирать нечего. */
export function PeriodSelect({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const { data = [] } = useQuery({
    ...periodsQuery(projectId),
    enabled: can('project.scope.read'),
  });
  const periods = [...data].sort((a, b) => b.seqNo - a.seqNo);
  const latest = periods[0];
  if (!latest || periods.length < 2) return null;
  return (
    <Select
      aria-label="Договорный период"
      value={params.get(PERIOD) ?? latest.id}
      onChange={(id) => {
        const next = new URLSearchParams(params);
        if (id === latest.id) next.delete(PERIOD);
        else next.set(PERIOD, id);
        setParams(next, { replace: true });
      }}
      options={periods.map(({ id, startsOn, endsOn }) => ({
        value: id,
        label: `${formatDate(startsOn)} — ${formatDate(endsOn)}`,
      }))}
    />
  );
}
