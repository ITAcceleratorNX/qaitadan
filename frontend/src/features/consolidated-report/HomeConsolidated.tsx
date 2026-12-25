import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { EmptyState } from '../../shared/ui/Feedback';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { Kpi } from '../adwave-report/format';
import { METRIC, metricValue } from '../production-economics/format';
import { consolidatedApi } from './api';
import { CONSOLIDATED } from './DirectionSwitch';
import { SourceProblem } from './format';

/** Финансы на главной, когда направление не выбрано: те же итоги, что в сводном отчёте. */
export function HomeConsolidated({ from, to }: { from: string; to: string }) {
  const report = useQuery({
    ...SENSITIVE,
    queryKey: [...consolidatedApi.key, 'home', from, to],
    queryFn: ({ signal }) =>
      consolidatedApi.projectsSummary({ from, to }, signal),
    placeholderData: keepPreviousData,
  });
  const data = report.error ? undefined : report.data;
  const parts = data?.directions.filter((d) => d.totals) ?? [];
  const main = data?.total ?? parts[0];
  const card = (metric: 'check' | 'cost' | 'margin' | 'marginPct') => {
    const total = main?.totals?.[metric];
    return (
      <Kpi
        label={METRIC[metric]}
        value={metricValue(metric, total?.value)}
        note={
          <>
            <div>
              по {total?.included ?? 0} из {total?.total ?? 0} периодов
            </div>
            {data?.total &&
              parts.map((d) => (
                <div key={d.id}>
                  {d.name}: {metricValue(metric, d.totals?.[metric].value)}
                </div>
              ))}
          </>
        }
      />
    );
  };
  return (
    <section className="overview-block" aria-label="Финансы">
      <h2>
        Финансы
        {!data?.total && parts.length === 1 && `: ${parts[0]?.name ?? ''}`}
      </h2>
      <ProtectedError error={report.error} />
      {report.isPending && <Loading />}
      {data && (
        <SourceProblem directions={data.directions} onRetry={report.refetch} />
      )}
      {main &&
        (main.periods === 0 ? (
          <EmptyState
            title="Нет данных"
            description="В выбранных датах договорные периоды не начинались."
          />
        ) : (
          <div className="kpi-grid">
            {card('check')}
            {card('cost')}
            {card('margin')}
            {card('marginPct')}
          </div>
        ))}
      {data && (
        <Link to={`${CONSOLIDATED}?tab=projects&from=${from}&to=${to}`}>
          Подробнее
        </Link>
      )}
    </section>
  );
}
