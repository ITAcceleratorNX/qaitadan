import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { compare } from '../../shared/lib/decimal';
import { formatDate } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import { Pager } from '../../shared/ui/Pager';
import { financeLink } from '../adwave-report/links';
import {
  PeriodFilters,
  usePeriodFilters,
} from '../adwave-report/PeriodFilters';
import { ReportShell } from '../adwave-report/ReportShell';
import { nextSort, pageOf, sortOf } from '../adwave-report/useReportParams';
import { metricDelta, metricValue } from '../production-economics/format';
import { money } from '../project-economics/format';
import {
  consolidatedApi,
  type Metric,
  type ProjectRow,
  type ProjectsFilter,
} from './api';
import { BasisModal } from './BasisModal';
import { Reasons, SourceProblem } from './format';
import { MetricModal } from './MetricModal';
import { ProjectsTotals, type MetricOf } from './ProjectsTotals';

const SORTS = [
  'project',
  'startsOn',
  'check',
  'cost',
  'margin',
  'marginPct',
  'marginDeviation',
] as const;
const LIMIT = 25;

/** Экономика двух направлений: договорный период — одна строка (ТЗ 4.1 §4). */
export function ProjectsReport() {
  const filters = usePeriodFilters();
  const { get, update, set, reset, from, to } = filters;
  const direction = get('direction');
  const filter: ProjectsFilter = {
    ...filters.filter,
    ...(direction && { directionId: direction }),
  };
  const [metric, setMetric] = useState<MetricOf>();
  const [opened, setOpened] = useState<{ row: ProjectRow; metric: Metric }>();
  const sort = sortOf(get('psort'), SORTS, {
    key: 'startsOn',
    direction: 'desc',
  });
  const order = { sort: sort.key, order: sort.direction };
  const page = pageOf(get('ppage'));
  // Ключ — весь отбор: запоздавший ответ прежнего запроса в новый экран не попадёт
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...consolidatedApi.key, 'projects', filter, order, page],
    queryFn: ({ signal }) =>
      consolidatedApi.projects(filter, order, { page, limit: LIMIT }, signal),
    placeholderData: keepPreviousData,
  });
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
          Показаны договорные периоды, начавшиеся с {formatDate(from)} по{' '}
          {formatDate(to)}; каждый входит целиком и один раз.
        </>
      }
      outdated="Одно из направлений ждёт пересчёта: показаны прежние суммы, выгрузка закрыта."
      onReset={reset}
      exportFile={async (version) => ({
        blob: await consolidatedApi.exportProjects(filter, order, version),
        name: `Consolidated_economics_${from}_${to}.xlsx`,
      })}
      filters={<PeriodFilters state={filters} summary={query.data?.summary} />}
    >
      {({ summary, rows }) => (
        <>
          <SourceProblem directions={summary.directions} onRetry={refresh} />
          <ProjectsTotals head={summary} onMetric={setMetric} />
          <DataTable<ProjectRow>
            label="Договорные периоды"
            rows={rows.items}
            rowKey={(r) => `${r.projectPeriodId}/${r.direction.id}`}
            sort={sort}
            onSort={(key) => {
              set({ psort: nextSort(sort, key) });
            }}
            columns={columns((row) => {
              setOpened({ row, metric: 'margin' });
            })}
            empty={
              <EmptyState
                title="Нет договорных периодов"
                description={
                  summary.available > 0
                    ? 'По выбранным фильтрам ничего не нашлось.'
                    : 'В этом диапазоне договорные периоды не начинались. Измените даты.'
                }
                action={
                  reset && (
                    <Button variant="secondary" onClick={reset}>
                      Сбросить фильтры
                    </Button>
                  )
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
              of={metric}
              filter={filter}
              version={summary.version}
              onRefresh={refresh}
              onClose={() => {
                setMetric(undefined);
              }}
            />
          )}
          {opened && (
            <BasisModal
              {...opened}
              filter={filter}
              version={summary.version}
              onMetric={(next) => {
                setOpened({ ...opened, metric: next });
              }}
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

const columns = (open: (row: ProjectRow) => void): Column<ProjectRow>[] => [
  {
    key: 'project',
    header: 'Проект',
    sortable: true,
    render: (r) => (
      <>
        <Link to={financeLink(r)}>{r.projectName}</Link>
        <div className="muted-line">
          {r.direction.name} · {r.responsible?.name ?? 'без ответственного'}
        </div>
        <button
          type="button"
          className="link-button"
          aria-label={`Из чего сложилось: ${r.projectName}, ${formatDate(r.startsOn)}`}
          onClick={() => {
            open(r);
          }}
        >
          Из чего сложилось
        </button>
      </>
    ),
  },
  {
    key: 'startsOn',
    header: 'Период',
    sortable: true,
    render: (r) => (
      <>
        <span className="nowrap">{formatDate(r.startsOn)} —</span>{' '}
        <span className="nowrap">{formatDate(r.endsOn)}</span>
      </>
    ),
  },
  {
    key: 'check',
    header: 'Чек',
    align: 'end',
    sortable: true,
    render: (r) => money(r.fact.check),
  },
  {
    key: 'cost',
    header: 'Себестоимость',
    align: 'end',
    sortable: true,
    render: (r) => money(r.fact.cost),
  },
  {
    key: 'plan',
    header: 'Маржа: план',
    align: 'end',
    render: (r) =>
      r.plan ? (
        <>
          {money(r.plan.margin)}
          <div className="muted-line">
            {metricValue('marginPct', r.plan.marginPct)}
          </div>
        </>
      ) : (
        <span className="muted-line">Нет плана</span>
      ),
  },
  {
    key: 'margin',
    header: 'Маржа: факт',
    align: 'end',
    sortable: true,
    render: (r) =>
      r.fact.margin ? (
        <>
          <span
            className={
              compare(r.fact.margin, '0') < 0 ? 'text-danger' : undefined
            }
          >
            {money(r.fact.margin)}
          </span>
          <div className="muted-line">
            {metricValue('marginPct', r.fact.marginPct)}
          </div>
        </>
      ) : (
        <span className="muted-line">Не рассчитано</span>
      ),
  },
  {
    key: 'marginDeviation',
    header: 'К плану',
    align: 'end',
    sortable: true,
    render: (r) => metricDelta('margin', r.deviation?.margin),
  },
  {
    key: 'data',
    header: 'Данные',
    render: (r) =>
      r.complete ? (
        <StatusBadge tone="success">Полные</StatusBadge>
      ) : (
        <>
          <StatusBadge tone="warning">Не хватает данных</StatusBadge>
          <Reasons direction={r.direction} reasons={r.reasons} brief />
        </>
      ),
  },
];
