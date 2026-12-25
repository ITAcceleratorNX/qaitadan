import { DataTable, type Column } from '../../shared/ui/DataTable';
import {
  METRIC,
  metricDelta,
  metricValue,
} from '../production-economics/format';
import { money } from '../project-economics/format';
import type { Metric, ProjectsSummary, Totals } from './api';

const COLUMNS = [
  'check',
  'fot',
  'contractors',
  'cost',
  'margin',
  'marginPct',
] as const;
const ARTICLES = [
  'check',
  'fot',
  'contractors',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
] as const;

/** Показатель и строка итогов, из которой его открыли; без направления — оба. */
export interface MetricOf {
  readonly metric: Metric;
  readonly value: string | null;
  readonly direction?: { readonly id: string; readonly name: string };
}
type Line = Pick<
  Totals,
  'periods' | 'incomplete' | 'totals' | 'marginCheck'
> & {
  readonly direction?: { readonly id: string; readonly name: string };
};

/** Итог и строки направлений: рядом с каждой суммой — по скольким периодам она посчитана. */
export function ProjectsTotals({
  head,
  onMetric,
}: {
  head: ProjectsSummary;
  onMetric: (of: MetricOf) => void;
}) {
  const own = head.directions.flatMap(
    ({ id, name, periods, incomplete, totals, marginCheck }): Line[] =>
      totals && periods !== null && incomplete !== null
        ? [
            {
              direction: { id, name },
              periods,
              incomplete,
              totals,
              marginCheck,
            },
          ]
        : [],
  );
  const lines: Line[] = [...(head.total ? [head.total] : []), ...own];
  const nameOf = (line: Line) => line.direction?.name ?? 'Оба направления';
  const main = head.total ?? head.directions.find((d) => d.totals);
  const comparison = main?.comparison;
  const missing = lines[0]?.incomplete ?? 0;
  return (
    <>
      {missing > 0 && lines[0] && (
        <p className="hint is-warning">
          Суммы неполные: у {missing} из {lines[0].periods} договорных периодов
          не хватает данных, в маржу они не вошли. Нажмите «
          {main?.totals?.margin.included} из {main?.totals?.margin.total}» под
          маржой, чтобы увидеть причины.
        </p>
      )}
      <DataTable<Line>
        label="Итоги по направлениям"
        rows={lines}
        rowKey={(r) => r.direction?.id ?? 'all'}
        rowClassName={(r) => (r.direction ? undefined : 'is-total')}
        empty={null}
        columns={[
          {
            key: 'direction',
            header: 'Направление',
            render: (r) => <strong>{nameOf(r)}</strong>,
          },
          ...COLUMNS.map((metric): Column<Line> => ({
            key: metric,
            header: METRIC[metric],
            align: 'end',
            render: (r) => {
              const { value, included, total } = r.totals[metric];
              if (metric === 'contractors' && total === 0 && r.periods > 0)
                return <span className="muted-line">в составе ФОТ</span>;
              return (
                <>
                  <strong>{metricValue(metric, value)}</strong>
                  {total > 0 && (
                    <button
                      type="button"
                      className="link-button"
                      aria-label={`${METRIC[metric]}, ${nameOf(r)}: состав, ${String(included)} из ${String(total)}`}
                      onClick={() => {
                        onMetric({
                          metric,
                          value,
                          ...(r.direction && { direction: r.direction }),
                        });
                      }}
                    >
                      {included} из {total}
                    </button>
                  )}
                  {metric === 'margin' && r.marginCheck && (
                    <div className="muted-line">
                      чеки в марже {money(r.marginCheck)}
                    </div>
                  )}
                </>
              );
            },
          })),
        ]}
      />
      {comparison && main.periods !== 0 && (
        <details className="disclosure">
          <summary>План и факт по статьям</summary>
          <p className="muted-line">
            Сравниваются только периоды, где по статье известны и план, и факт.
          </p>
          <DataTable
            label="План и факт"
            rows={ARTICLES.map((key) => ({ key, ...comparison[key] }))}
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
                    ? `${String(r.included)} из ${String(main.periods)}`
                    : 'Не с чем сравнить',
              },
            ]}
          />
        </details>
      )}
    </>
  );
}
