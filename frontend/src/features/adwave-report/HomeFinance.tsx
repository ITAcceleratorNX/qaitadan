import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { EmptyState } from '../../shared/ui/Feedback';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { reportApi } from './api';
import { Kpi, METRIC, metricValue } from './format';

/** Финансы AdWave на главной: те же итоги, что в отчёте, за выбранные даты (ТЗ 2.7 §1). */
export function HomeFinance({ from, to }: { from: string; to: string }) {
  const report = useQuery({
    ...SENSITIVE,
    queryKey: [...reportApi.key, 'home', from, to],
    queryFn: ({ signal }) => reportApi.projectsSummary({ from, to }, signal),
    placeholderData: keepPreviousData,
  });
  const data = report.error ? undefined : report.data;
  const card = (metric: 'check' | 'fot' | 'cost' | 'margin' | 'marginPct') => {
    const total = data?.totals[metric];
    return (
      <Kpi
        label={METRIC[metric]}
        value={metricValue(metric, total?.value)}
        note={`по ${String(total?.included ?? 0)} из ${String(total?.total ?? 0)} периодов`}
      />
    );
  };
  return (
    <section className="overview-block" aria-label="Финансы">
      <h2>Финансы</h2>
      <ProtectedError error={report.error} />
      {report.isPending && <Loading />}
      {data &&
        (data.periods === 0 ? (
          <EmptyState
            title="Нет данных"
            description="В выбранных датах договорные периоды AdWave не начинались."
          />
        ) : (
          <div className="kpi-grid">
            {card('check')}
            {card('fot')}
            {card('cost')}
            {card('margin')}
            {card('marginPct')}
            <Kpi
              label="Неполных периодов"
              value={data.incomplete}
              note={`всего договорных периодов: ${String(data.periods)}`}
            />
          </div>
        ))}
      {data && (
        <Link to={`/finance/adwave-report?tab=projects&from=${from}&to=${to}`}>
          Подробнее
        </Link>
      )}
    </section>
  );
}
