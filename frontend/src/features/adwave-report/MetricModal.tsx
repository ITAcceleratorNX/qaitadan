import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Modal } from '../../shared/ui/Modal';
import { Loading } from '../../shared/ui/QueryState';
import { reportApi, type Metric, type ProjectsFilter } from './api';
import { METRIC, metricValue, Reasons } from './format';
import { financeLink } from './links';
import { ReportError } from './ReportShell';

/** Состав показателя: какие периоды вошли, какие исключены и почему (ТЗ 2.7 §3). */
export function MetricModal({
  metric,
  filter,
  version,
  onRefresh,
  onClose,
}: {
  metric: Metric;
  filter: ProjectsFilter;
  version: string;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const parts = useQuery({
    ...SENSITIVE,
    queryKey: [...reportApi.key, 'metric', metric, version],
    queryFn: ({ signal }) => reportApi.metric(metric, filter, version, signal),
  });
  const data = parts.data;
  return (
    <Modal title={METRIC[metric]} onClose={onClose}>
      <ReportError error={parts.error} onRefresh={onRefresh} />
      {parts.isPending && <Loading />}
      {data && !parts.error && (
        <div className="report-table">
          <p>
            Рассчитано по {data.included} из {data.total} периодов:{' '}
            <strong>{metricValue(metric, data.value)}</strong>
            {metric === 'marginPct' &&
              ' — маржа, делённая на чек тех же периодов, а не среднее процентов'}
          </p>
          <DataTable
            label={`Состав показателя «${METRIC[metric]}»`}
            // Исключённые — первыми: ради них состав обычно и открывают
            rows={[
              ...data.items.filter((r) => !r.included),
              ...data.items.filter((r) => r.included),
            ]}
            rowKey={(r) => r.projectPeriodId}
            empty={<p className="hint">Периодов нет.</p>}
            columns={[
              {
                key: 'project',
                header: 'Проект и период',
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
                header: 'Участие',
                render: (r) =>
                  r.included ? (
                    <StatusBadge tone="success">Вошёл</StatusBadge>
                  ) : (
                    <>
                      <StatusBadge tone="warning">Исключён</StatusBadge>
                      {r.reasons.length > 0 ? (
                        <Reasons reasons={r.reasons} />
                      ) : (
                        <div className="muted-line">
                          Процент не считается при нулевом чеке
                        </div>
                      )}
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
