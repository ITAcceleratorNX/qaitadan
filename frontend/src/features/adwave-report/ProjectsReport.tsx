import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { Pager } from '../../shared/ui/Pager';
import { reportApi, type Metric, type ProjectRow } from './api';
import { MetricModal } from './MetricModal';
import { PeriodFilters, usePeriodFilters } from './PeriodFilters';
import { PeriodModal } from './PeriodModal';
import { projectColumns } from './projectColumns';
import { PlanFact, ProjectsTotals } from './ProjectsTotals';
import { ReportShell } from './ReportShell';
import { nextSort, pageOf, sortOf } from './useReportParams';

const SORTS = [
  'project',
  'startsOn',
  'check',
  'fot',
  'cost',
  'margin',
  'marginPct',
  'marginDeviation',
] as const;
const LIMIT = 25;

/** Вкладка «Экономика проектов» (ТЗ 2.7 §3): договорный период — одна строка. */
export function ProjectsReport() {
  const filters = usePeriodFilters();
  const [metric, setMetric] = useState<Metric>();
  const [opened, setOpened] = useState<ProjectRow>();
  const { get, update, set, reset, from, to, filter } = filters;
  const sort = sortOf(get('psort'), SORTS, {
    key: 'startsOn',
    direction: 'desc',
  });
  const order = { sort: sort.key, order: sort.direction };
  const page = pageOf(get('ppage'));
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...reportApi.key, 'projects', filter, order, page],
    queryFn: ({ signal }) =>
      reportApi.projects(filter, order, { page, limit: LIMIT }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.summary.state === 'UPDATING' ? 5_000 : false,
  });
  const summary = query.data?.summary;
  const refresh = () => {
    setMetric(undefined);
    setOpened(undefined);
    void query.refetch();
  };
  return (
    <ReportShell
      query={query}
      rowsLabel="Договорных периодов"
      rule={
        <>
          Договорные периоды, начавшиеся с {formatDate(from)} по{' '}
          {formatDate(to)} включительно. Период входит целиком и один раз, даже
          если заканчивается в другом месяце.
        </>
      }
      onReset={reset}
      exportFile={async (version) => ({
        blob: await reportApi.exportProjects(filter, order, version),
        name: `AdWave_economics_${from}_${to}.xlsx`,
      })}
      filters={<PeriodFilters state={filters} summary={summary} />}
    >
      {({ summary: head, rows }) => (
        <>
          <ProjectsTotals head={head} onMetric={setMetric} />
          <PlanFact head={head} />
          <DataTable<ProjectRow>
            label="Экономика проектов AdWave"
            rows={rows.items}
            rowKey={(r) => r.projectPeriodId}
            sort={sort}
            onSort={(key) => {
              set({ psort: nextSort(sort, key) });
            }}
            columns={projectColumns(setOpened)}
            empty={
              <EmptyState
                title="Нет договорных периодов"
                description={
                  head.available > 0
                    ? 'По выбранным фильтрам ничего не нашлось. Измените или сбросьте фильтры.'
                    : 'В этом диапазоне договорные периоды не начинались. Измените даты.'
                }
              />
            }
            footer={
              <Pager
                {...rows.meta}
                onChange={(next) => {
                  update({ ppage: String(next) });
                }}
              />
            }
          />
          {metric && (
            <MetricModal
              metric={metric}
              filter={filter}
              version={head.version}
              onRefresh={refresh}
              onClose={() => {
                setMetric(undefined);
              }}
            />
          )}
          {opened && (
            <PeriodModal
              row={opened}
              filter={filter}
              version={head.version}
              onRefresh={refresh}
              onClose={() => {
                setOpened(undefined);
              }}
            />
          )}
        </>
      )}
    </ReportShell>
  );
}
