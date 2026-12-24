import { signedMoney } from '../../shared/lib/format';
import { formatMonth } from '../accruals/format';
import { percent2, points2 } from '../adwave-report/format';
import { money, NOT_CALCULATED } from '../project-economics/format';
import { useReferences } from '../references/ReferencesContext';
import type { Metric, Reason } from './api';

export const METRIC: Record<Metric, string> = {
  check: 'Чек',
  fot: 'ФОТ',
  contractors: 'Подряд',
  team: 'Стоимость команды',
  teamConfirmed: 'в том числе подтверждено',
  teamPreliminary: 'в том числе предварительно',
  tax: 'Налог по модели',
  admin: 'Административные расходы',
  cost: 'Себестоимость',
  margin: 'Маржа',
  marginPct: 'Маржинальность',
};
export const ARTICLES: readonly Metric[] = [
  'check',
  'fot',
  'contractors',
  'team',
  'teamConfirmed',
  'teamPreliminary',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
];

type Value = string | null | undefined;
export const metricValue = (metric: Metric, value: Value) =>
  metric === 'marginPct' ? percent2(value) : money(value);
export const metricDelta = (metric: Metric, value: Value) =>
  metric === 'marginPct' ? points2(value) : value ? signedMoney(value) : '—';
/** Значение показателя, если он в наборе есть: у плана нет разбивки по статусам. */
export const pick = (values: object | null | undefined, metric: Metric) =>
  (values as Partial<Record<Metric, string | null>> | null | undefined)?.[
    metric
  ];

/** Где пользователь исправляет причину. */
const FIX: Partial<Record<string, string>> = {
  CHECK_MISSING: 'договор проекта',
  PARAMETERS_MISSING: 'Финансы → Финансовые настройки',
  ADMIN_BASE_MISSING: 'Финансы → Финансовые настройки',
  COSTS_MISSING: 'вкладка «Команда» проекта, затем Финансы → Начисления',
  LINES_NEED_REVIEW: 'Финансы → Начисления',
  MONTH_NOT_CALCULATED: 'Финансы → Начисления → «Рассчитать»',
  SALARY_BASE_MISSING: 'условия оплаты в карточке сотрудника',
  SALARY_SPLIT_RULE_MISSING: 'нужно решение финансиста',
  ADMIN_SALARY_SPLIT_MISSING: 'нужно решение финансиста',
  PERIOD_UNKNOWN: 'Финансы → Начисления',
  ADJUSTMENT_PERIOD_AMBIGUOUS: 'Финансы → Начисления',
};

/** Чего не хватает и где это внести; brief — без второй части, для строки таблицы. */
export function Reasons({
  reasons,
  brief = false,
}: {
  reasons: readonly (Reason & { employeeName?: string | null })[];
  brief?: boolean;
}) {
  const { label } = useReferences();
  const texts: Partial<Record<string, string>> = NOT_CALCULATED;
  return (
    <ul className="plain-list">
      {reasons.map((r) => {
        const fix = FIX[r.code];
        return (
          <li key={JSON.stringify(r)}>
            <div className={brief ? 'muted-line' : undefined}>
              {[
                texts[r.code] ?? r.code,
                r.issue && label('accrualBlocker', r.issue),
                r.month && formatMonth(r.month),
                r.employeeName,
              ]
                .filter(Boolean)
                .join(' · ')}
              {!brief && fix && (
                <div className="muted-line">Где исправить: {fix}</div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
