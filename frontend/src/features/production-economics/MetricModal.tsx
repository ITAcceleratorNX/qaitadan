import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Modal } from '../../shared/ui/Modal';
import { Loading } from '../../shared/ui/QueryState';
import { financeLink } from '../adwave-report/links';
import { ReportError } from '../adwave-report/ReportShell';
import { productionApi, type Filter, type Metric } from './api';
import { METRIC, metricValue, Reasons } from './format';

/** Состав показателя: какие проекты вошли, какие нет и чего им не хватает (ТЗ 3.5). */
export function MetricModal({
  metric,
  filter,
  version,
  onRefresh,
  onClose,
}: {
  metric: Metric;
  filter: Filter;
  version: string;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const parts = useQuery({
    ...SENSITIVE,
    queryKey: [...productionApi.key, 'metric', metric, filter, version],
    queryFn: ({ signal }) =>
      productionApi.metric(metric, filter, version, signal),
  });
  const data = parts.error ? undefined : parts.data;
  return (
    <Modal title={METRIC[metric]} onClose={onClose}>
      <ReportError error={parts.error} onRefresh={onRefresh} />
      {parts.isPending && <Loading />}
      {data && (
        <div className="report-table">
          <p>
            Посчитано по {data.included} из {data.total}:{' '}
            <strong>{metricValue(metric, data.value)}</strong>
            {metric === 'marginPct' &&
              ' — маржа, делённая на чек тех же проектов, а не среднее процентов'}
          </p>
          <DataTable
            label={`Состав показателя «${METRIC[metric]}»`}
            // Не вошедшие — первыми: ради них состав обычно и открывают
            rows={[
              ...data.items.filter((r) => !r.included),
              ...data.items.filter((r) => r.included),
            ]}
            rowKey={(r) => r.projectPeriodId}
            empty={<p className="hint">Проектов нет.</p>}
            columns={[
              {
                key: 'project',
                header: 'Проект',
                render: (r) => (
                  <>
                    <Link to={financeLink(r)}>{r.projectName}</Link>
                    <div className="muted-line">
                      {formatDate(r.startsOn)} — {formatDate(r.endsOn)}
                    </div>
                  </>
                ),
              },
              {
                key: 'value',
                header: 'Значение',
                align: 'end',
                render: (r) => metricValue(metric, r.value),
              },
              {
                key: 'state',
                header: 'В сумме',
                render: (r) =>
                  r.included ? (
                    <StatusBadge tone="success">Вошёл</StatusBadge>
                  ) : (
                    <>
                      <StatusBadge tone="warning">Не вошёл</StatusBadge>
                      <Reasons reasons={r.reasons} />
                    </>
                  ),
              },
            ]}
          />
        </div>
      )}
    </Modal>
  );
}
