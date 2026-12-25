import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { Pager } from '../../shared/ui/Pager';
import {
  PeriodFilters,
  usePeriodFilters,
} from '../adwave-report/PeriodFilters';
import { ReportShell } from '../adwave-report/ReportShell';
import { nextSort, pageOf, sortOf } from '../adwave-report/useReportParams';
import { useAuth } from '../auth/AuthContext';
import { DirectionSwitch } from '../consolidated-report/DirectionSwitch';
import { EconomicsDetailsModal } from '../project-economics/EconomicsDetailsModal';
import { productionApi, type Metric, type Row, type Summary } from './api';
import { columns } from './columns';
import { MetricModal } from './MetricModal';
import { PlanFact, Totals } from './Totals';

const SORTS = [
  'project',
  'startsOn',
  'check',
  'fot',
  'contractors',
  'cost',
  'margin',
  'marginPct',
  'marginDeviation',
] as const;
const LIMIT = 25;

/** Финансы → Отчёт Production (ТЗ 3.5): договорный период — одна строка, расчёт на сервере. */
export default function ProductionReportPage() {
  const { can } = useAuth();
  if (!can('analytics.read') || !can('project.finance.read'))
    return (
      <EmptyState
        title="Данные недоступны"
        description="Нужны право «Управленческая аналитика» и доступ к марже проектов."
      />
    );
  return (
    <>
      <DirectionSwitch tab="projects" current="PRODUCTION" />
      <Report />
    </>
  );
}

function Report() {
  const filters = usePeriodFilters();
  const { get, update, set, reset, from, to, filter } = filters;
  const [metric, setMetric] = useState<Metric>();
  const [opened, setOpened] = useState<string>();
  const sort = sortOf(get('psort'), SORTS, {
    key: 'startsOn',
    direction: 'desc',
  });
  const order = { sort: sort.key, order: sort.direction };
  const page = pageOf(get('ppage'));
  // Ключ — весь отбор: запоздавший ответ прежнего запроса в новый экран не попадёт
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...productionApi.key, filter, order, page],
    queryFn: ({ signal }) =>
      productionApi.report(filter, order, { page, limit: LIMIT }, signal),
    placeholderData: keepPreviousData,
  });
  return (
    <ReportShell
      query={query}
      rowsLabel="Договорных периодов"
      rule={
        <>
          Договорный период — срок договора с клиентом, обычно месяц. Показаны
          начавшиеся с {formatDate(from)} по {formatDate(to)}; каждый входит
          целиком и один раз.
        </>
      }
      outdated={
        <>
          После расчёта месяца изменились условия оплаты, команда или договор.
          Показаны прежние суммы, выгрузка закрыта. Пересчитайте месяц в разделе{' '}
          <Link to="/finance/accruals">«Начисления»</Link>.
        </>
      }
      onReset={reset}
      exportFile={async (version) => ({
        blob: await productionApi.export(filter, order, version),
        name: `Production_economics_${from}_${to}.xlsx`,
      })}
      filters={<PeriodFilters state={filters} summary={query.data?.summary} />}
    >
      {({ summary, rows }) => (
        <>
          <Totals head={summary} onMetric={setMetric} />
          <PlanFact head={summary} />
          <DataTable<Row>
            label="Экономика проектов Production"
            rows={rows.items}
            rowKey={(r) => r.projectPeriodId}
            sort={sort}
            onSort={(key) => {
              set({ psort: nextSort(sort, key) });
            }}
            columns={columns(setOpened)}
            empty={<Empty summary={summary} onReset={reset} />}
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
              version={summary.version}
              onRefresh={() => {
                setMetric(undefined);
                void query.refetch();
              }}
              onClose={() => {
                setMetric(undefined);
              }}
            />
          )}
          {opened && (
            <EconomicsDetailsModal
              periodId={opened}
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

function Empty({
  summary,
  onReset,
}: {
  summary: Summary;
  onReset: (() => void) | undefined;
}) {
  return (
    <EmptyState
      title="Нет договорных периодов"
      description={
        summary.available > 0
          ? 'По выбранным фильтрам ничего не нашлось.'
          : 'В этом диапазоне договорные периоды не начинались. Измените даты.'
      }
      action={
        onReset && (
          <Button variant="secondary" onClick={onReset}>
            Сбросить фильтры
          </Button>
        )
      }
    />
  );
}
