import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { compare, sum } from '../../shared/lib/decimal';
import { formatDate } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Modal } from '../../shared/ui/Modal';
import { Loading } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { financeLink } from '../adwave-report/links';
import { ReportError } from '../adwave-report/ReportShell';
import { COMPONENT, EXCLUSION } from '../production-economics/CostLines';
import {
  METRIC,
  metricDelta,
  metricValue,
} from '../production-economics/format';
import { money } from '../project-economics/format';
import {
  consolidatedApi,
  type Basis,
  type Metric,
  type ProjectRow,
  type ProjectsFilter,
} from './api';
import { Reasons } from './format';

const KIND: Partial<Record<string, string>> = {
  ...COMPONENT,
  PART: 'Ставка за период',
};
const EXCLUDED: Partial<Record<string, string>> = EXCLUSION;

/** Из маржи — к статье расхода, из статьи — к начислениям (ТЗ 4.1 §3). */
export function BasisModal({
  row,
  metric,
  filter,
  version,
  onMetric,
  onRefresh,
  onClose,
}: {
  row: ProjectRow;
  metric: Metric;
  filter: ProjectsFilter;
  version: string;
  onMetric: (metric: Metric) => void;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const basis = useQuery({
    ...SENSITIVE,
    queryKey: [
      ...consolidatedApi.key,
      'basis',
      row.projectPeriodId,
      metric,
      filter,
      version,
    ],
    queryFn: ({ signal }) =>
      consolidatedApi.basis(
        row.projectPeriodId,
        metric,
        filter,
        version,
        signal,
      ),
  });
  const data = basis.error ? undefined : basis.data;
  return (
    <Modal title={`${row.projectName}: ${METRIC[metric]}`} onClose={onClose}>
      <p className="muted-line">
        {row.direction.name} · {formatDate(row.startsOn)} —{' '}
        {formatDate(row.endsOn)} ·{' '}
        <Link to={financeLink(row)}>Финансы проекта</Link>
      </p>
      {metric !== 'margin' && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            onMetric('margin');
          }}
        >
          Назад к марже
        </Button>
      )}
      <ReportError error={basis.error} onRefresh={onRefresh} />
      {basis.isPending && <Loading />}
      {data && (
        <div className="report-table">
          <p>
            <strong>
              {data.value ? metricValue(metric, data.value) : 'Не рассчитано'}
            </strong>
            {data.plan &&
              ` · план ${metricValue(metric, data.plan)}, отклонение ${metricDelta(metric, data.deviation)}`}
          </p>
          <Reasons direction={row.direction} reasons={data.reasons} />
          {data.parts.length > 0 && <Parts data={data} onMetric={onMetric} />}
          {(metric === 'fot' || metric === 'contractors') && (
            <Lines data={data} />
          )}
        </div>
      )}
    </Modal>
  );
}

function Parts({
  data,
  onMetric,
}: {
  data: Basis;
  onMetric: (metric: Metric) => void;
}) {
  return (
    <DataTable
      label="Статьи"
      rows={data.parts}
      rowKey={(p) => p.metric}
      empty={null}
      columns={[
        {
          key: 'metric',
          header: 'Статья',
          render: (p) =>
            p.metric === 'fot' || p.metric === 'contractors' ? (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  onMetric(p.metric);
                }}
              >
                {METRIC[p.metric]}
              </button>
            ) : (
              METRIC[p.metric]
            ),
        },
        {
          key: 'plan',
          header: 'План',
          align: 'end',
          render: (p) => metricValue(p.metric, p.plan),
        },
        {
          key: 'value',
          header: 'Расчётный факт',
          align: 'end',
          render: (p) =>
            p.value ? metricValue(p.metric, p.value) : 'Не рассчитано',
        },
        {
          key: 'deviation',
          header: 'Отклонение',
          align: 'end',
          render: (p) => metricDelta(p.metric, p.deviation),
        },
      ]}
    />
  );
}

function Lines({ data }: { data: Basis }) {
  if (!data.detailed)
    return (
      <p className="hint">
        Начисления сотрудников видны с правом «Основания начислений».
      </p>
    );
  const known = sum(
    data.lines.filter((l) => !l.exclusion).map((l) => l.amount),
  );
  return (
    <>
      {!data.value && compare(known, '0') !== 0 && (
        <p className="hint is-warning">
          Посчитана только часть: {money(known)}. В маржу она не входит, пока не
          устранена причина.
        </p>
      )}
      <DataTable
        label="Начисления периода"
        rows={data.lines}
        rowKey={(l) => l.key}
        empty={<p className="hint">Начислений нет.</p>}
        columns={[
          {
            key: 'employee',
            header: 'Получатель',
            render: (l) => (
              <>
                <Link to={`/team/employees/${l.employeeId}`}>
                  {l.employeeName ?? 'Без имени'}
                </Link>
                <div className="muted-line">
                  {KIND[l.component] ?? l.component} · {formatMonth(l.month)}
                </div>
              </>
            ),
          },
          {
            key: 'amount',
            header: 'Сумма',
            align: 'end',
            render: (l) => money(l.amount),
          },
          {
            key: 'state',
            header: 'Статус',
            render: (l) => (
              <>
                <StatusBadge tone={l.confirmed ? 'success' : 'info'}>
                  {l.confirmed ? 'Подтверждено' : 'Предварительно'}
                </StatusBadge>
                {l.exclusion && (
                  <div className="muted-line">
                    {EXCLUDED[l.exclusion] ?? l.exclusion}
                  </div>
                )}
              </>
            ),
          },
        ]}
      />
    </>
  );
}
