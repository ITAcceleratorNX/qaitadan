import { DataTable } from '../../shared/ui/DataTable';
import { money } from '../project-economics/format';
import type { Metric, ProjectsSummary } from './api';
import { Kpi, METRIC, metricDelta, metricValue } from './format';

const PLAN_METRICS = [
  'check',
  'fot',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
] as const;

/** Карточки итогов: у каждой видно, по скольким периодам она посчитана. */
export function ProjectsTotals({
  head,
  onMetric,
}: {
  head: ProjectsSummary;
  onMetric: (metric: Metric) => void;
}) {
  const { totals, comparison } = head;
  const card = (metric: Metric, extra?: string) => {
    const { value, included, total } = totals[metric];
    return (
      <Kpi
        label={METRIC[metric]}
        value={value ? metricValue(metric, value) : '—'}
        note={
          <>
            {extra && <div>{extra}</div>}
            {total > 0 && (
              <button
                type="button"
                className="link-button"
                aria-label={`${METRIC[metric]}: состав, ${String(included)} из ${String(total)} периодов`}
                onClick={() => {
                  onMetric(metric);
                }}
              >
                По {included} из {total} периодов
              </button>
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
          Частичные данные: {head.incomplete} из {head.periods} периодов
          посчитаны не полностью. Они не вошли в суммы, где значения нет, —
          откройте состав показателя, чтобы увидеть причины.
        </p>
      )}
      <div className="kpi-grid">
        {card('check')}
        {card(
          'fot',
          totals.fot.value
            ? `подтверждён ${money(totals.fotConfirmed.value)}, предварительно ${money(totals.fotPreliminary.value)}`
            : undefined,
        )}
        {card(
          'cost',
          totals.cost.value
            ? 'в том числе ФОТ, модельный налог и административные расходы'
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
              : 'Нет сопоставимых данных'
          }
        />
      </div>
    </>
  );
}

/** План и факт только по тем периодам, где известны обе стороны. */
export function PlanFact({ head }: { head: ProjectsSummary }) {
  if (head.periods === 0) return null;
  return (
    <details className="disclosure">
      <summary>План и факт по статьям</summary>
      <DataTable
        label="План и факт AdWave"
        rows={PLAN_METRICS.map((key) => ({ key, ...head.comparison[key] }))}
        rowKey={(r) => r.key}
        empty={null}
        columns={[
          { key: 'label', header: 'Показатель', render: (r) => METRIC[r.key] },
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
            header: 'Сопоставимо',
            render: (r) =>
              r.included > 0
                ? `${String(r.included)} из ${String(head.periods)}`
                : 'Нет сопоставимых данных',
          },
        ]}
      />
    </details>
  );
}
