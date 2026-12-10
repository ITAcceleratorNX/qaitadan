import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  CalculationResponse,
  DealResponse,
} from '../../../shared/api/schema';
import { formatDateTime, formatMoney } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { calculationsApi, calculationsKey } from './api';
import { CalculationEditor } from './CalculationEditor';
import { CalculationResult } from './CalculationResult';

const STATUS = {
  DRAFT: { text: 'Черновик', tone: 'neutral' },
  FIXED: { text: 'Зафиксирован — выбран', tone: 'success' },
  SUPERSEDED: { text: 'Заменён', tone: 'neutral' },
} as const;

/**
 * «Расчёт проекта» в карточке сделки (1.4–1.6): выбранная зафиксированная версия, история
 * с итогами для сравнения и правка черновика. Видят те, кому разрешена маржа сделки.
 */
export function CalculationPanel({ deal }: { deal: DealResponse }) {
  const [editing, setEditing] = useState<{ base?: CalculationResponse }>();
  const key = calculationsKey(deal.id);
  const context = useQuery({
    queryKey: [...key, 'context'],
    queryFn: ({ signal }) => calculationsApi.context(deal.id, signal),
  });
  const list = useQuery({
    queryKey: [...key, 'list'],
    queryFn: ({ signal }) => calculationsApi.list(deal.id, signal),
  });
  const versions = list.data ?? [];
  const fixed = versions.find((v) => v.status === 'FIXED');
  const draft = versions.find((v) => v.status === 'DRAFT');
  const shown = fixed ?? draft;
  const editable = context.data?.editable === true;
  return (
    <section className="card-section" aria-labelledby="deal-calculation">
      <div className="card-section-head">
        <h3 id="deal-calculation">Расчёт проекта</h3>
        {editable && (
          <Button
            variant="secondary"
            onClick={() => {
              setEditing({ base: draft ?? fixed });
            }}
          >
            {draft
              ? 'Продолжить черновик'
              : fixed
                ? 'Новая версия на основе выбранной'
                : 'Рассчитать'}
          </Button>
        )}
      </div>
      <ErrorBanner error={context.error ?? list.error} />
      {(context.isPending || list.isPending) && <Loading />}
      {list.data && versions.length === 0 && (
        <p className="hint">
          Расчёта ещё нет. До 1.5 нужна зафиксированная версия.
        </p>
      )}
      {shown && (
        <>
          <p className="muted-line">
            Показан расчёт №{shown.number}: {STATUS[shown.status].text}
            {shown.fixedAt ? `, ${formatDateTime(shown.fixedAt)}` : ''}
          </p>
          <CalculationResult result={shown.result} />
        </>
      )}
      {versions.length > 1 && <History versions={versions} />}
      {editing && context.data && (
        <CalculationEditor
          dealId={deal.id}
          directionId={deal.directionId ?? null}
          context={context.data}
          base={editing.base}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      )}
    </section>
  );
}

/** История версий: итоги рядом для сравнения; выбранная версия отмечена. */
function History({ versions }: { versions: readonly CalculationResponse[] }) {
  const money = (value?: string | null) => (value ? formatMoney(value) : '—');
  return (
    <div className="calc-table-scroll">
      <table className="data-table calc-history">
        <caption>История версий</caption>
        <thead>
          <tr>
            <th>№</th>
            <th>Статус</th>
            <th>Цена</th>
            <th>Себестоимость</th>
            <th>Маржа</th>
            <th>%</th>
            <th>Изменён</th>
          </tr>
        </thead>
        <tbody>
          {versions.map((v) => {
            const totals = v.result.totals;
            return (
              <tr key={v.id} aria-current={v.status === 'FIXED' || undefined}>
                <td>{v.number}</td>
                <td>
                  <StatusBadge tone={STATUS[v.status].tone}>
                    {STATUS[v.status].text}
                  </StatusBadge>
                </td>
                <td>{money(v.price)}</td>
                <td>{money(totals?.costTotal)}</td>
                <td>{money(totals?.margin)}</td>
                <td>
                  {totals ? `${totals.marginPct.replace('.', ',')}%` : '—'}
                </td>
                <td>{formatDateTime(v.updatedAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
