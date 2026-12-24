import { DataTable } from '../../shared/ui/DataTable';
import { Kpi } from '../adwave-report/format';
import { money } from '../project-economics/format';
import type { Metric, PlanMetric, Summary } from './api';
import { METRIC, metricDelta, metricValue } from './format';

const PLAN_METRICS: readonly PlanMetric[] = [
  'check',
  'fot',
  'contractors',
  'team',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
];

/** Итоги всей выборки: у каждого видно, по скольким проектам он посчитан (ТЗ 3.5). */
export function Totals({
  head,
  onMetric,
}: {
  head: Summary;
  onMetric: (metric: Metric) => void;
}) {
  const { totals, comparison, unlinked } = head;
  const composition = (metric: Metric, text: string, label: string) => (
    <button
      type="button"
      className="link-button"
      aria-label={label}
      onClick={() => {
        onMetric(metric);
      }}
    >
      {text}
    </button>
  );
  const card = (metric: Metric, extra?: string) => {
    const { value, included, total } = totals[metric];
    const coverage = `${String(included)} из ${String(total)}`;
    return (
      <Kpi
        label={METRIC[metric]}
        value={
          value
            ? metricValue(metric, value)
            : total === 0
              ? 'Нет данных'
              : 'Не рассчитано'
        }
        note={
          <>
            {extra && <div>{extra}</div>}
            {total > 0 &&
              composition(
                metric,
                `Посчитано ${coverage}`,
                `${METRIC[metric]}: состав, ${coverage}`,
              )}
          </>
        }
      />
    );
  };
  return (
    <>
      {head.incomplete > 0 && (
        <p className="hint is-warning">
          Суммы неполные. По {head.incomplete} из {head.periods} договорных
          периодов не внесены данные, поэтому их маржа не посчитана.{' '}
          {composition(
            'margin',
            'Посмотреть, чего не хватает',
            'Посмотреть, чего не хватает',
          )}
        </p>
      )}
      <div className="kpi-grid">
        {card('check')}
        {card('fot')}
        {card('contractors')}
        {card(
          'cost',
          totals.team.value
            ? `команда: подтверждено ${money(totals.teamConfirmed.value)}, предварительно ${money(totals.teamPreliminary.value)}`
            : undefined,
        )}
        {card('margin')}
        {card('marginPct')}
        <Kpi
          label="Маржа к плану"
          value={
            comparison.margin.included > 0
              ? metricDelta('margin', comparison.margin.deviation)
              : '—'
          }
          note={
            comparison.margin.included > 0
              ? `${metricDelta('marginPct', comparison.marginPct.deviation)} · план и факт есть у ${String(comparison.margin.included)} из ${String(head.periods)}`
              : 'Нет проектов с планом и фактом'
          }
        />
      </div>
      {unlinked && unlinked.count > 0 && (
        <p className="hint">
          Начисления без проекта, в отчёт не входят: {unlinked.count} на{' '}
          {money(unlinked.amount)}.
        </p>
      )}
    </>
  );
}

/** План и факт только по тем проектам, где известны обе стороны. */
export function PlanFact({ head }: { head: Summary }) {
  if (head.periods === 0) return null;
  return (
    <details className="disclosure">
      <summary>План и факт по статьям</summary>
      <DataTable
        label="План и факт Production"
        rows={PLAN_METRICS.map((key) => ({ key, ...head.comparison[key] }))}
        rowKey={(r) => r.key}
        empty={null}
        columns={[
          { key: 'label', header: 'Статья', render: (r) => METRIC[r.key] },
          {
            key: 'plan',
            header: 'План',
            align: 'end',
            render: (r) => metricValue(r.key, r.plan),
          },
          {
            key: 'fact',
            header: 'Расчётный факт',
            align: 'end',
            render: (r) => metricValue(r.key, r.fact),
          },
          {
            key: 'deviation',
            header: 'Отклонение',
            align: 'end',
            render: (r) => metricDelta(r.key, r.deviation),
          },
          {
            key: 'included',
            header: 'Сравнили',
            render: (r) =>
              r.included > 0
                ? `${String(r.included)} из ${String(head.periods)}`
                : 'Не с чем сравнить',
          },
        ]}
      />
    </details>
  );
}
