import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate, today } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterSelect } from '../../shared/ui/FilterBar';
import { Pager } from '../../shared/ui/Pager';
import {
  reportApi,
  type Metric,
  type ProjectRow,
  type ProjectsFilter,
} from './api';
import { options } from './format';
import { MetricModal } from './MetricModal';
import { PeriodModal } from './PeriodModal';
import { projectColumns } from './projectColumns';
import { PlanFact, ProjectsTotals } from './ProjectsTotals';
import { ReportShell } from './ReportShell';
import {
  isDate,
  nextSort,
  pageOf,
  sortOf,
  useReportParams,
} from './useReportParams';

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

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const monthEnd = (date: string) => {
  const [year = 0, month = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
};

/** Вкладка «Экономика проектов» (ТЗ 2.7 §3): договорный период — одна строка. */
export function ProjectsReport() {
  const { get, update } = useReportParams();
  const [metric, setMetric] = useState<Metric>();
  const [opened, setOpened] = useState<ProjectRow>();
  const from = isDate(get('from')) ? get('from') : monthStart(today());
  const to = isDate(get('to')) ? get('to') : monthEnd(from);
  const complete = get('data');
  const filter: ProjectsFilter = {
    from,
    to,
    ...(get('project') && { projectId: get('project') }),
    ...(get('responsible') && { responsibleUserId: get('responsible') }),
    ...((complete === 'COMPLETE' || complete === 'INCOMPLETE') && {
      completeness: complete,
    }),
    ...(get('negative') && { negativeMargin: true }),
    ...(get('below') && { belowPlan: true }),
  };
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
  const set = (values: Record<string, string>) => {
    update({ ...values, ppage: '' });
  };
  const summary = query.data?.summary;
  const refresh = () => {
    setMetric(undefined);
    setOpened(undefined);
    void query.refetch();
  };
  const filtered = [
    'project',
    'responsible',
    'data',
    'negative',
    'below',
    'from',
    'to',
  ].some((key) => get(key));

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
      onReset={
        filtered
          ? () => {
              set({
                project: '',
                responsible: '',
                data: '',
                negative: '',
                below: '',
                from: '',
                to: '',
              });
            }
          : undefined
      }
      exportFile={async (version) => ({
        blob: await reportApi.exportProjects(filter, order, version),
        name: `AdWave_economics_${from}_${to}.xlsx`,
      })}
      filters={
        <>
          <span className="field-inline report-range">
            Начало договорного периода с
            <DateInput
              label="Начало договорного периода с"
              value={from}
              max={to}
              onValueChange={(value) => {
                if (value) set({ from: value, to });
              }}
            />
          </span>
          <span className="field-inline report-range">
            по
            <DateInput
              label="Начало договорного периода по"
              value={to}
              min={from}
              onValueChange={(value) => {
                if (value) set({ from, to: value });
              }}
            />
          </span>
          <FilterSelect
            label="Проект"
            any="Все проекты"
            value={get('project')}
            onChange={(project) => {
              set({ project });
            }}
            options={options(summary?.projects)}
          />
          <FilterSelect
            label="Ответственный"
            any="Все ответственные"
            value={get('responsible')}
            onChange={(responsible) => {
              set({ responsible });
            }}
            options={options(summary?.responsibles)}
          />
          <FilterSelect
            label="Полнота данных"
            any="Любая полнота"
            value={complete}
            onChange={(data) => {
              set({ data });
            }}
            options={[
              { value: 'COMPLETE', label: 'Полные данные' },
              { value: 'INCOMPLETE', label: 'Есть пропуски' },
            ]}
          />
          <Check
            label="Отрицательная маржа"
            checked={Boolean(get('negative'))}
            onChange={(on) => {
              set({ negative: on ? '1' : '' });
            }}
          />
          <Check
            label="Ниже плана"
            checked={Boolean(get('below'))}
            onChange={(on) => {
              set({ below: on ? '1' : '' });
            }}
          />
        </>
      }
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

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="check-line">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {label}
    </label>
  );
}
