import type { ReactNode } from 'react';
import { movePoint, round } from '../../shared/lib/decimal';
import { signedMoney } from '../../shared/lib/format';
import { formatMonth } from '../accruals/format';
import { issueLabel } from '../adwave-payroll/labels';
import { FIX, money, NOT_CALCULATED } from '../project-economics/format';
import type { Metric, ProjectRow } from './api';

const number2 = (value: string) =>
  round(value, 2).replace('.', ',').replace('-', '−');

/** Доля маржи 0,1771 → «17,71 %»; нет значения — «—», а не ноль. */
export const percent2 = (value: string | null | undefined) =>
  value ? `${number2(movePoint(value, 2))} %` : '—';

/** Отклонение маржинальности — в процентных пунктах. */
export const points2 = (value: string | null | undefined) =>
  value
    ? `${/^-|^0(\.0+)?$/.test(value) ? '' : '+'}${number2(value)} п. п.`
    : '—';

export const metricValue = (
  metric: Metric,
  value: string | null | undefined,
) => (metric === 'marginPct' ? percent2(value) : money(value));
export const metricDelta = (
  metric: Metric,
  value: string | null | undefined,
) =>
  metric === 'marginPct' ? points2(value) : value ? signedMoney(value) : '—';

export const METRIC: Record<Metric, string> = {
  check: 'Сумма договорных чеков',
  fot: 'ФОТ проекта',
  fotConfirmed: 'Подтверждённый ФОТ',
  fotPreliminary: 'Предварительный ФОТ',
  tax: 'Модельный налог',
  admin: 'Доля административных расходов',
  cost: 'Себестоимость',
  margin: 'Маржа',
  marginPct: 'Маржинальность',
};

const REASON: Partial<Record<string, string>> = NOT_CALCULATED;
type Reason = ProjectRow['reasons'][number];

const reasonText = (r: Reason) =>
  [
    REASON[r.code] ?? r.code,
    r.month && formatMonth(r.month),
    r.issue && issueLabel(r.issue),
  ]
    .filter(Boolean)
    .join(' · ');

/** Почему значения нет и где это исправить; brief — без второй части, для строки таблицы. */
export function Reasons({
  reasons,
  brief = false,
}: {
  reasons: readonly Reason[];
  brief?: boolean;
}) {
  if (reasons.length === 0) return null;
  if (brief)
    return (
      <>
        {reasons.map((r) => (
          <div className="muted-line" key={JSON.stringify(r)}>
            {reasonText(r)}
          </div>
        ))}
      </>
    );
  return (
    <ul className="plain-list">
      {reasons.map((r) => {
        return (
          <li key={JSON.stringify(r)}>
            <div>
              {reasonText(r)}
              {FIX[r.code] && (
                <div className="muted-line">Где исправить: {FIX[r.code]}</div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Kpi({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}

/** Варианты фильтра из ответа сервера. */
export const options = (
  items: readonly { id: string; name: string }[] | undefined,
) => (items ?? []).map(({ id, name }) => ({ value: id, label: name }));
