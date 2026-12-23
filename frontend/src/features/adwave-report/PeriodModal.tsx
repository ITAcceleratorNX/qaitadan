import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate, formatDateTime } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { Modal } from '../../shared/ui/Modal';
import { Loading } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { CHANGE_SOURCE } from '../adwave-payroll/labels';
import { STATEMENT_STATUS } from '../adwave-payroll/statements/api';
import { useAuth } from '../auth/AuthContext';
import { FotBreakdown } from '../project-economics/FotBreakdown';
import { money } from '../project-economics/format';
import {
  reportApi,
  type Metric,
  type ProjectPeriod,
  type ProjectRow,
  type ProjectsFilter,
} from './api';
import { METRIC, metricDelta, metricValue, Reasons } from './format';
import { financeLink } from './links';
import { ReportError } from './ReportShell';

const ARTICLES: { key: Metric; part?: string }[] = [
  { key: 'check' },
  { key: 'fot' },
  { key: 'fotConfirmed', part: 'в том числе подтверждённый' },
  { key: 'fotPreliminary', part: 'в том числе предварительный' },
  { key: 'tax' },
  { key: 'admin' },
  { key: 'cost' },
  { key: 'margin' },
  { key: 'marginPct' },
];

/** Из чего сложился период: статьи, версии расчётов, причина отклонения, основания. */
export function PeriodModal({
  row,
  filter,
  version,
  onRefresh,
  onClose,
}: {
  row: ProjectRow;
  filter: ProjectsFilter;
  version: string;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const period = useQuery({
    ...SENSITIVE,
    queryKey: [...reportApi.key, 'period', row.projectPeriodId, version],
    queryFn: ({ signal }) =>
      reportApi.period(row.projectPeriodId, filter, version, signal),
  });
  const data = period.error ? undefined : period.data;
  return (
    <Modal
      title={`${row.projectName}: ${formatDate(row.startsOn)} — ${formatDate(row.endsOn)}`}
      onClose={onClose}
    >
      <ReportError error={period.error} onRefresh={onRefresh} />
      {period.isPending && <Loading />}
      {data && (
        <div className="report-table">
          <Articles data={data} />
          {!data.plan && (
            <p className="hint">Плана периода нет: отклонения не считаются.</p>
          )}
          {!data.complete && (
            <div className="hint is-warning">
              <strong>Посчитано не всё.</strong> Известная часть ФОТ:{' '}
              {money(data.fotKnown)}.
              <Reasons reasons={data.reasons} />
            </div>
          )}
          {data.refund && (
            <p className="hint">
              Возврат клиенту {money(data.refund)} показан отдельно: в чек и
              себестоимость он не входит.
            </p>
          )}
          <Sources data={data} />
          {can('accrual.basis.read') && (
            <FotBreakdown periodId={data.projectPeriodId} version={version} />
          )}
          <p>
            <Link to={financeLink(data)}>Открыть «Проект → Финансы»</Link>
          </p>
        </div>
      )}
    </Modal>
  );
}

function Articles({ data }: { data: ProjectPeriod }) {
  const side = (values: ProjectPeriod['plan'], key: Metric) =>
    values && key in values ? values[key as keyof typeof values] : null;
  return (
    <DataTable
      label="Статьи периода"
      rows={ARTICLES}
      rowKey={(r) => r.key}
      empty={null}
      columns={[
        {
          key: 'label',
          header: 'Показатель',
          render: (r) =>
            r.part ? (
              <span className="muted-line">{r.part}</span>
            ) : r.key === 'check' ? (
              'Чек'
            ) : (
              METRIC[r.key]
            ),
        },
        {
          key: 'plan',
          header: 'План',
          align: 'end',
          render: (r) => metricValue(r.key, side(data.plan, r.key)),
        },
        {
          key: 'fact',
          header: 'Расчётный факт',
          align: 'end',
          render: (r) => metricValue(r.key, data.fact[r.key]),
        },
        {
          key: 'deviation',
          header: 'Отклонение',
          align: 'end',
          render: (r) => metricDelta(r.key, side(data.deviation, r.key)),
        },
      ]}
    />
  );
}

function Sources({ data }: { data: ProjectPeriod }) {
  return (
    <section className="card-section">
      <h3>Источники</h3>
      <ul className="plain-list">
        {data.runs.map((run) => (
          <li key={run.runId}>
            <span>{formatMonth(run.month)}</span>
            <span className="muted-line">
              расчёт, версия {run.version}
              {run.statementStatus &&
                ` · ведомость: ${(STATEMENT_STATUS[run.statementStatus] ?? run.statementStatus).toLowerCase()}`}
            </span>
          </li>
        ))}
        {data.changes.map((change) => (
          <li key={`${change.sourceType}-${change.createdAt}`}>
            <span>
              Пересчитано: {CHANGE_SOURCE[change.sourceType] ?? 'правка данных'}
            </span>
            <span className="muted-line">
              {formatDateTime(change.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      {data.runs.length === 0 && (
        <p className="hint">Месяцы периода ещё не рассчитаны.</p>
      )}
    </section>
  );
}
