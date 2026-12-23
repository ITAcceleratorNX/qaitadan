import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDateTime, formatMoney, today } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import { ErrorBanner, ProtectedError } from '../../shared/ui/QueryState';
import { RecordTabs } from '../../shared/ui/RecordPage';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';
import { monthOf, monthOptions } from '../accruals/format';
import { AdjustmentModal } from './AdjustmentModal';
import { payrollApi, payrollKey, type PayrollRun } from './api';
import { EmployeeBreakdown } from './EmployeeBreakdown';
import { Issues } from './Issues';
import { RUN_STATUS } from './labels';
import { RefreshStatus } from './RefreshStatus';
import { StatementsPanel } from './statements/StatementsPanel';

type Row = Awaited<ReturnType<typeof payrollApi.employees>>['items'][number];

/**
 * Финансы → Зарплата AdWave (ТЗ 2.2 §7): предварительный расчёт месяца, итоги, строка на
 * сотрудника с расшифровкой и поправки. Это черновик: выплаты и закрытие — вне экрана.
 */
export default function AdwavePayrollPage() {
  const { can } = useAuth();
  const current = monthOf(today());
  // Ссылка из экономики проекта открывает ведомость нужного месяца
  const [params] = useSearchParams();
  const linked = params.get('month') ?? '';
  const [month, setMonth] = useState(
    /^\d{4}-\d{2}-01$/.test(linked) ? linked : current,
  );
  const [opened, setOpened] = useState<string>();
  const [adjusting, setAdjusting] = useState(false);
  const [tab, setTab] = useState(
    params.get('tab') === 'statements' ? 'statements' : 'run',
  );
  const cache = useQueryClient();
  const state = useQuery({
    ...SENSITIVE,
    queryKey: payrollKey(month),
    queryFn: ({ signal }) => payrollApi.month(month, signal),
  });
  const run = state.data?.current ?? null;
  const rows = useQuery({
    ...SENSITIVE,
    queryKey: [...payrollKey(month), 'employees', run?.id],
    queryFn: ({ signal }) =>
      payrollApi.employees(run?.id ?? '', { page: 1 }, signal),
    enabled: Boolean(run),
  });
  const refresh = () =>
    cache.invalidateQueries({ queryKey: payrollKey(month) });
  const calculate = useMutation({
    mutationFn: () => payrollApi.run(month, crypto.randomUUID(), run?.version),
    onSettled: refresh,
  });
  const check = useMutation({ mutationFn: () => payrollApi.check(month) });
  const canRun = can('accrual.calculate');

  const columns: Column<Row>[] = [
    {
      key: 'employee',
      header: 'Сотрудник',
      render: (row) => (
        <>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setOpened(row.employeeId);
            }}
          >
            {row.employeeName}
          </button>
          {!row.complete && (
            <div className="muted-line">
              Предварительно, есть неполные данные
            </div>
          )}
        </>
      ),
    },
    {
      key: 'month',
      header: 'Итог месяца',
      align: 'end',
      render: (r) => formatMoney(r.monthTotal),
    },
    {
      key: 'incoming',
      header: 'Входящий остаток',
      align: 'end',
      render: (r) => formatMoney(r.incoming),
    },
    {
      key: 'pay',
      header: 'Предварительно к выплате',
      align: 'end',
      render: (r) => <strong>{formatMoney(r.preliminary)}</strong>,
    },
  ];

  const calculation = (
    <div>
      <div className="filter-bar">
        <div className="button-row">
          {can('accrual.adjust') && (
            <Button
              variant="ghost"
              onClick={() => {
                setAdjusting(true);
              }}
            >
              Поправка или штраф
            </Button>
          )}
          {canRun && (
            <Button
              variant="secondary"
              loading={check.isPending}
              onClick={() => {
                check.mutate();
              }}
            >
              Проверить данные
            </Button>
          )}
          {canRun && (
            <Button
              loading={calculate.isPending}
              onClick={() => {
                calculate.mutate();
              }}
            >
              {run ? 'Пересчитать' : 'Рассчитать'}
            </Button>
          )}
        </div>
      </div>
      <ErrorBanner error={calculate.error ?? check.error} />
      {check.data && (
        <Issues issues={check.data.issues} title="Проверка данных" />
      )}
      {state.error ? (
        <ProtectedError error={state.error} />
      ) : !run ? (
        state.isPending ? null : (
          <EmptyState
            title="Расчёта за месяц пока нет"
            description="Проверьте данные и нажмите «Рассчитать». Результат — черновик для сверки."
          />
        )
      ) : (
        <>
          <RunSummary run={run} />
          <DataTable
            label="Зарплата AdWave по сотрудникам"
            columns={columns}
            rows={rows.data?.items ?? []}
            rowKey={(r) => r.employeeId}
            loading={rows.isPending}
            empty={<EmptyState title="В расчёте нет сотрудников" />}
          />
        </>
      )}
      {opened && run && (
        <EmployeeBreakdown
          runId={run.id}
          employeeId={opened}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
      {adjusting && (
        <AdjustmentModal
          month={month}
          employees={(rows.data?.items ?? []).map((r) => ({
            id: r.employeeId,
            name: r.employeeName,
            preliminary: r.preliminary,
          }))}
          onClose={() => {
            setAdjusting(false);
          }}
          onSaved={refresh}
        />
      )}
    </div>
  );

  return (
    <div>
      <div className="filter-bar">
        <Select
          aria-label="Месяц"
          value={month}
          onChange={setMonth}
          options={monthOptions(current)}
        />
      </div>
      <RefreshStatus key={month} month={month} />
      <RecordTabs
        label="Зарплата AdWave"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'run', label: 'Расчёт', content: calculation },
          {
            id: 'statements',
            label: 'Ведомости',
            content: <StatementsPanel month={month} />,
          },
        ]}
      />
    </div>
  );
}

function RunSummary({ run }: { run: PayrollRun }) {
  const t = run.totals;
  return (
    <section className="payroll-summary" aria-label="Итоги расчёта">
      <div className="payroll-summary-head">
        <StatusBadge tone={run.status === 'DRAFT' ? 'info' : 'warning'}>
          {RUN_STATUS[run.status] ?? run.status}
        </StatusBadge>
        {run.stale && <StatusBadge tone="warning">Нужен пересчёт</StatusBadge>}
        <span className="muted-line">
          Рассчитано {formatDateTime(run.createdAt)}
        </span>
      </div>
      <dl className="detail-grid">
        <Total label="Предварительно к выплате" value={t.preliminary} strong />
        <Total label="Новые части" value={t.newParts} />
        <Total label="Оклады" value={t.salaries} />
        <Total label="Штрафы" value={t.penalties} />
        <Total label="Поправки" value={t.adjustments} />
        <Total label="Входящий остаток" value={t.incoming} />
        <Total label="На будущие месяцы" value={t.future} />
      </dl>
      {t.incompleteEmployees > 0 && (
        <p className="hint is-warning">
          Неполные данные у {t.incompleteEmployees} чел.: их суммы
          предварительные. Откройте строку, чтобы увидеть, чего не хватает.
        </p>
      )}
      {t.refunds.length > 0 && (
        <p className="hint">
          Возврат клиентам при расторжении (отдельно от зарплаты):{' '}
          {t.refunds.map((r) => formatMoney(r.amount)).join(', ')}
        </p>
      )}
    </section>
  );
}

function Total({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {strong ? <strong>{formatMoney(value)}</strong> : formatMoney(value)}
      </dd>
    </div>
  );
}
