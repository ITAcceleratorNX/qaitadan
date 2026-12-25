import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { today } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterSelect } from '../../shared/ui/FilterBar';
import { Pager } from '../../shared/ui/Pager';
import { Select } from '../../shared/ui/Select';
import { formatMonth, monthOf, monthOptions } from '../accruals/format';
import { options } from '../adwave-report/format';
import { ReportShell } from '../adwave-report/ReportShell';
import {
  nextSort,
  pageOf,
  sortOf,
  useReportParams,
} from '../adwave-report/useReportParams';
import { money } from '../project-economics/format';
import { AccrualsTotals } from './AccrualsTotals';
import {
  consolidatedApi,
  type AccrualsFilter,
  type AccrualsSummary,
  type PayRow,
} from './api';
import {
  CONFLICT_TEXT,
  PAY_STATES,
  PayState,
  SALARY_PLACE,
  SourceProblem,
} from './format';
import { RecipientModal } from './RecipientModal';

const SORTS = [
  'employee',
  'salary',
  'variable',
  'incoming',
  'payable',
  'future',
] as const;
const LIMIT = 25;
const FILTERS = ['project', 'employee', 'status', 'type', 'month'];

/** Начисления двух направлений: сотрудник — одна строка месяца (ТЗ 4.1 §5). */
export function AccrualsReport() {
  const { get, update } = useReportParams();
  const [opened, setOpened] = useState<PayRow>();
  const current = monthOf(today());
  const month = /^\d{4}-\d{2}-01$/.test(get('month')) ? get('month') : current;
  const status = PAY_STATES.find((s) => s.value === get('status'))?.value;
  const type = (['EMPLOYEE', 'PARTNER'] as const).find(
    (t) => t === get('type'),
  );
  const filter: AccrualsFilter = {
    month,
    ...(get('direction') && { directionId: get('direction') }),
    ...(get('project') && { projectId: get('project') }),
    ...(get('employee') && { employeeId: get('employee') }),
    ...(status && { status }),
    ...(type && { recipientType: type }),
  };
  const sort = sortOf(get('asort'), SORTS, {
    key: 'employee',
    direction: 'asc',
  });
  const order = { sort: sort.key, order: sort.direction };
  const page = pageOf(get('apage'));
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...consolidatedApi.key, 'accruals', filter, order, page],
    queryFn: ({ signal }) =>
      consolidatedApi.accruals(filter, order, { page, limit: LIMIT }, signal),
    placeholderData: keepPreviousData,
  });
  const set = (values: Record<string, string>) => {
    update({ ...values, apage: '', bpage: '' });
  };
  const reset = FILTERS.some((key) => get(key))
    ? () => {
        set(Object.fromEntries(FILTERS.map((key) => [key, ''])));
      }
    : undefined;
  const refresh = () => {
    setOpened(undefined);
    void query.refetch();
  };
  const summary = query.data?.summary;
  const tableOf = (head: AccrualsSummary) => ({
    sort,
    onSort: (key: string) => {
      set({ asort: nextSort(sort, key) });
    },
    columns: columns(head, setOpened),
  });
  return (
    <ReportShell
      query={query}
      rowsLabel="Сотрудников"
      rule={
        <>
          Расчётный месяц: {formatMonth(month)}. Сотрудник — одна строка, даже
          если работает в двух направлениях; общий оклад учтён один раз.
        </>
      }
      outdated="Начисления одного из направлений ждут пересчёта: показаны прежние суммы, выгрузка закрыта."
      onReset={reset}
      exportFile={async (version) => ({
        blob: await consolidatedApi.exportAccruals(filter, order, version),
        name: `Consolidated_accruals_${month.slice(0, 7)}.xlsx`,
      })}
      filters={
        <>
          <Select
            aria-label="Расчётный месяц"
            value={month}
            onChange={(value) => {
              set({ month: value });
            }}
            options={monthOptions(current)}
          />
          <FilterSelect
            label="Получатель"
            any="Все получатели"
            value={get('employee')}
            onChange={(employee) => {
              set({ employee });
            }}
            options={options(summary?.recipients)}
          />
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
            label="Статус начисления"
            any="Любой статус"
            value={status ?? ''}
            onChange={(value) => {
              set({ status: value });
            }}
            options={PAY_STATES}
          />
          <FilterSelect
            label="Тип получателя"
            any="Сотрудники и партнёры"
            value={type ?? ''}
            onChange={(value) => {
              set({ type: value });
            }}
            options={[
              { value: 'EMPLOYEE', label: 'Сотрудники' },
              { value: 'PARTNER', label: 'Партнёры' },
            ]}
          />
        </>
      }
    >
      {({ summary: head, rows }) => (
        <>
          <SourceProblem directions={head.directions} onRetry={refresh} />
          <AccrualsTotals head={head} />
          {type !== 'PARTNER' && (
            <DataTable<PayRow>
              label="Сотрудники"
              rows={rows.items}
              rowKey={(r) => r.key}
              {...tableOf(head)}
              empty={
                <EmptyState
                  title="Начислений нет"
                  description={
                    head.available > 0
                      ? 'По выбранным фильтрам сотрудников не нашлось.'
                      : 'За этот месяц расчёта ещё не было. Выберите другой месяц.'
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
                    update({ apage: String(next) });
                  }}
                />
              }
            />
          )}
          {type !== 'EMPLOYEE' && (
            <Partners
              filter={filter}
              version={head.version}
              table={tableOf(head)}
              page={pageOf(get('bpage'))}
              order={order}
              onPage={(next) => {
                update({ bpage: String(next) });
              }}
            />
          )}
          {opened && (
            <RecipientModal
              row={opened}
              directions={head.directions}
              month={head.month}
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

/** Внешние исполнители — отдельной таблицей: в итоги сотрудников они не входят. */
function Partners({
  filter,
  version,
  table,
  page,
  order,
  onPage,
}: {
  filter: AccrualsFilter;
  version: string;
  table: Pick<
    Parameters<typeof DataTable<PayRow>>[0],
    'columns' | 'sort' | 'onSort'
  >;
  page: number;
  order: { sort: (typeof SORTS)[number]; order: 'asc' | 'desc' };
  onPage: (page: number) => void;
}) {
  const partners = useQuery({
    ...SENSITIVE,
    queryKey: [
      ...consolidatedApi.key,
      'partners',
      filter,
      order,
      page,
      version,
    ],
    queryFn: ({ signal }) =>
      consolidatedApi.recipients(
        'PARTNER',
        filter,
        order,
        { page, limit: LIMIT },
        version,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const data = partners.error ? undefined : partners.data;
  if (!data || data.meta.total === 0) return null;
  return (
    <section className="card-section">
      <h3>Партнёры</h3>
      <DataTable<PayRow>
        label="Партнёры"
        rows={data.items}
        rowKey={(r) => r.key}
        {...table}
        empty={null}
        footer={<Pager {...data.meta} onChange={onPage} />}
      />
    </section>
  );
}

const columns = (
  head: AccrualsSummary,
  open: (row: PayRow) => void,
): Column<PayRow>[] => {
  const names = new Map(head.directions.map((d) => [d.id, d.name]));
  const amount = (
    key: 'salary' | 'variable' | 'adjustments' | 'incoming' | 'future',
    header: string,
  ): Column<PayRow> => ({
    key,
    header,
    align: 'end',
    sortable: key !== 'adjustments',
    render: (r) => money(r[key]),
  });
  return [
    {
      key: 'employee',
      header: 'Получатель',
      sortable: true,
      render: (r) => (
        <>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              open(r);
            }}
          >
            {r.employeeName}
          </button>
          {r.directions.map((d) => (
            <div className="muted-line" key={d.directionId}>
              {names.get(d.directionId)}:{' '}
              {money(
                head.byProject ? d.projectAmount : (d.payable ?? d.variable),
              )}
              {SALARY_PLACE[d.salaryPlace] &&
                ` · ${SALARY_PLACE[d.salaryPlace] ?? ''}`}
            </div>
          ))}
        </>
      ),
    },
    ...(head.byProject ? [] : [amount('salary', 'Оклад')]),
    amount('variable', 'Переменная'),
    amount('adjustments', 'Поправки'),
    amount('incoming', 'Входящий'),
    {
      key: 'payable',
      header: head.byProject ? 'Начисления по проекту' : 'К выплате',
      align: 'end',
      sortable: true,
      render: (r) => (
        <strong>{money(head.byProject ? r.projectAmount : r.payable)}</strong>
      ),
    },
    amount('future', 'Будущий'),
    {
      key: 'state',
      header: 'Статус',
      render: (r) => (
        <>
          <PayState state={r.state} />
          {r.conflicts.map((c) => (
            <div className="muted-line" key={c}>
              {CONFLICT_TEXT[c]}
            </div>
          ))}
        </>
      ),
    },
  ];
};
