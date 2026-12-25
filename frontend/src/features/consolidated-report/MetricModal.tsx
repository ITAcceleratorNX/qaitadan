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
import { METRIC, metricValue } from '../production-economics/format';
import { consolidatedApi, type ProjectsFilter } from './api';
import { Reasons } from './format';
import type { MetricOf } from './ProjectsTotals';

/** Состав показателя: какие периоды вошли, какие нет и почему (ТЗ 4.1 §3). */
export function MetricModal({
  of: { metric, value, direction },
  filter,
  version,
  onRefresh,
  onClose,
}: {
  of: MetricOf;
  filter: ProjectsFilter;
  version: string;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const parts = useQuery({
    ...SENSITIVE,
    queryKey: [...consolidatedApi.key, 'metric', metric, filter, version],
    queryFn: ({ signal }) =>
      consolidatedApi.metric(metric, filter, version, signal),
  });
  // Строка направления — часть той же версии: второй запрос не нужен
  const items = (parts.error ? undefined : parts.data)?.items.filter(
    (r) => !direction || r.direction.id === direction.id,
  );
  const included = items?.filter((r) => r.included) ?? [];
  return (
    <Modal
      title={`${METRIC[metric]}: ${direction?.name ?? 'оба направления'}`}
      onClose={onClose}
    >
      <ReportError error={parts.error} onRefresh={onRefresh} />
      {parts.isPending && <Loading />}
      {items && (
        <div className="report-table">
          <p>
            Посчитано по {included.length} из {items.length}:{' '}
            <strong>{metricValue(metric, value)}</strong>
            {metric === 'marginPct' &&
              ' — маржа, делённая на чеки тех же периодов, а не среднее процентов'}
          </p>
          <DataTable
            label={`Состав показателя «${METRIC[metric]}»`}
            // Не вошедшие — первыми: ради них состав обычно и открывают
            rows={[...items.filter((r) => !r.included), ...included]}
            rowKey={(r) => `${r.projectPeriodId}/${r.direction.id}`}
            empty={<p className="hint">Договорных периодов нет.</p>}
            columns={[
              {
                key: 'project',
                header: 'Проект',
                render: (r) => (
                  <>
                    <Link to={financeLink(r)}>{r.projectName}</Link>
                    <div className="muted-line">
                      {r.direction.name} · {formatDate(r.startsOn)} —{' '}
                      {formatDate(r.endsOn)}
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
                      <Reasons direction={r.direction} reasons={r.reasons} />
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
