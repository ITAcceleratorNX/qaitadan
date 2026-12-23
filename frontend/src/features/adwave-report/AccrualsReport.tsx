import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { compare, sum } from '../../shared/lib/decimal';
import { signedMoney, today } from '../../shared/lib/format';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { FilterSelect } from '../../shared/ui/FilterBar';
import { Pager } from '../../shared/ui/Pager';
import { Select } from '../../shared/ui/Select';
import { formatMonth, monthOf, monthOptions } from '../accruals/format';
import { STATEMENT_STATUS } from '../adwave-payroll/statements/api';
import { money } from '../project-economics/format';
import {
  reportApi,
  type AccrualRow,
  type AccrualsFilter,
  type AccrualsSummary,
} from './api';
import { EmployeeModal } from './EmployeeModal';
import { Kpi, options } from './format';
import { statementLink } from './links';
import { ReportShell } from './ReportShell';
import { nextSort, pageOf, sortOf, useReportParams } from './useReportParams';

const SORTS = [
  'employee',
  'confirmed',
  'preliminary',
  'incoming',
  'payable',
  'future',
] as const;
const STATES = ['CONFIRMED', 'PRELIMINARY', 'NEEDS_REVIEW'] as const;
const STATE: Record<string, { label: string; tone: Tone }> = {
  CONFIRMED: { label: 'Подтверждено', tone: 'success' },
  PRELIMINARY: { label: 'Предварительно', tone: 'info' },
  NEEDS_REVIEW: { label: 'Требует уточнения', tone: 'warning' },
};
const LIMIT = 25;

/** Вкладка «Начисления» (ТЗ 2.7 §4): сотрудник — одна строка расчётного месяца. */
export function AccrualsReport() {
  const { get, update } = useReportParams();
  const [opened, setOpened] = useState<AccrualRow>();
  const current = monthOf(today());
  const month = /^\d{4}-\d{2}-01$/.test(get('month')) ? get('month') : current;
  const status = STATES.find((s) => s === get('status'));
  const filter: AccrualsFilter = {
    month,
    ...(get('project') && { projectId: get('project') }),
    ...(get('employee') && { employeeId: get('employee') }),
    ...(status && { status }),
  };
  const sort = sortOf(get('asort'), SORTS, {
    key: 'employee',
    direction: 'asc',
  });
  const order = { sort: sort.key, order: sort.direction };
  const page = pageOf(get('apage'));
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...reportApi.key, 'accruals', filter, order, page],
    queryFn: ({ signal }) =>
      reportApi.accruals(filter, order, { page, limit: LIMIT }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.summary.state === 'UPDATING' ? 5_000 : false,
  });
  const set = (values: Record<string, string>) => {
    update({ ...values, apage: '' });
  };
  const summary = query.data?.summary;
  const filtered = ['project', 'employee', 'status', 'month'].some((key) =>
    get(key),
  );
  return (
    <ReportShell
      query={query}
      rowsLabel="Сотрудников"
      rule={
        <>
          Расчётный месяц: {formatMonth(month)}. Одна строка — один сотрудник,
          по всем его проектам и ролям.
        </>
      }
      onReset={
        filtered
          ? () => {
              set({ project: '', employee: '', status: '', month: '' });
            }
          : undefined
      }
      exportFile={async (version) => ({
        blob: await reportApi.exportAccruals(filter, order, version),
        name: `AdWave_accruals_${month.slice(0, 7)}.xlsx`,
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
            label="Сотрудник"
            any="Все сотрудники"
            value={get('employee')}
            onChange={(employee) => {
              set({ employee });
            }}
            options={options(summary?.employeeOptions)}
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
            options={STATES.map((s) => ({
              value: s,
              label: STATE[s]?.label ?? s,
            }))}
          />
        </>
      }
    >
      {({ summary: head, rows }) => (
        <>
          <Totals head={head} />
          <DataTable<AccrualRow>
            label="Начисления AdWave"
            rows={rows.items}
            rowKey={(r) => r.employeeId}
            sort={sort}
            onSort={(key) => {
              set({ asort: nextSort(sort, key) });
            }}
            columns={columns(head, setOpened)}
            empty={
              <EmptyState
                title="Начислений нет"
                description={
                  head.available > 0
                    ? 'По выбранным фильтрам ничего не нашлось. Измените или сбросьте фильтры.'
                    : 'За этот месяц расчёта ещё не было. Выберите другой месяц.'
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
          {opened && (
            <EmployeeModal
              row={opened}
              filter={filter}
              version={head.version}
              onRefresh={() => {
                setOpened(undefined);
                void query.refetch();
              }}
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

function Totals({ head }: { head: AccrualsSummary }) {
  const { statement } = head;
  return (
    <>
      <p>
        {statement ? (
          <>
            <Link to={statementLink(head.month)}>
              Ведомость за {formatMonth(head.month)}
            </Link>
            :{' '}
            {(
              STATEMENT_STATUS[statement.status] ?? statement.status
            ).toLowerCase()}
            , версия {statement.revision}
          </>
        ) : (
          'Ведомости за месяц ещё нет: начисления показаны по расчёту, а сумма к выплате появится вместе с ведомостью.'
        )}
      </p>
      {head.incomplete > 0 && (
        <p className="hint is-warning">
          Частичные данные: у {head.incomplete} из {head.employees} сотрудников
          чего-то не хватает для полного расчёта. Откройте строку, чтобы увидеть
          причину.
        </p>
      )}
      <div className="kpi-grid">
        <Kpi label="Сотрудников" value={head.employees} />
        <Kpi label="Подтверждённые части" value={money(head.confirmed)} />
        <Kpi label="Предварительные части" value={money(head.preliminary)} />
        {head.salary !== null && (
          <Kpi label="Оклады" value={money(head.salary)} />
        )}
        <Kpi
          label="Штрафы и поправки"
          value={signedMoney(sum([head.penalties, head.adjustments]))}
        />
        <Kpi
          label="Входящий остаток"
          value={money(head.incoming)}
          note={
            head.openingBalance && compare(head.openingBalance, '0') !== 0
              ? `в том числе из прежнего реестра ${money(head.openingBalance)}`
              : 'уже входит в части месяца'
          }
        />
        {head.projectAmount !== null ? (
          <Kpi
            label="Начисления по проекту"
            value={money(head.projectAmount)}
            note="без общего оклада и поправок без проекта"
          />
        ) : (
          <Kpi
            label="К выплате"
            value={money(head.payable)}
            note={statement ? 'по ведомости' : 'ведомости ещё нет'}
          />
        )}
        <Kpi
          label="Будущий остаток"
          value={money(head.future)}
          note="перейдёт на следующие месяцы"
        />
      </div>
    </>
  );
}

const columns = (
  head: AccrualsSummary,
  open: (row: AccrualRow) => void,
): Column<AccrualRow>[] => {
  const amount = (
    key: 'confirmed' | 'preliminary' | 'incoming' | 'future',
    header: string,
  ): Column<AccrualRow> => ({
    key,
    header,
    align: 'end',
    sortable: true,
    render: (r) => money(r[key]),
  });
  return [
    {
      key: 'employee',
      header: 'Сотрудник',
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
          <div className="muted-line">
            {r.projects.map((p) => p.name).join(', ') || 'Без проектов'}
          </div>
          <StatusBadge tone={STATE[r.state]?.tone ?? 'neutral'}>
            {STATE[r.state]?.label ?? r.state}
          </StatusBadge>
          {r.carryProblems > 0 && (
            <div className="muted-line">Расхождение в остатке</div>
          )}
        </>
      ),
    },
    amount('confirmed', 'Подтверждено'),
    amount('preliminary', 'Предварительно'),
    ...(head.salary !== null
      ? [
          {
            key: 'salary',
            header: 'Оклад',
            align: 'end' as const,
            render: (r: AccrualRow) => money(r.salary),
          },
        ]
      : []),
    {
      key: 'corrections',
      header: 'Поправки',
      align: 'end',
      render: (r) => signedMoney(sum([r.penalties, r.adjustments])),
    },
    amount('incoming', 'Входящий'),
    {
      key: 'payable',
      header: head.projectAmount !== null ? 'По проекту' : 'К выплате',
      align: 'end',
      sortable: true,
      render: (r) => (
        <strong>
          {money(head.projectAmount !== null ? r.projectAmount : r.payable)}
        </strong>
      ),
    },
    amount('future', 'Будущий'),
  ];
};
