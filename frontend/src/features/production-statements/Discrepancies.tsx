import { useState } from 'react';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { sum } from '../../shared/lib/decimal';
import { formatMoney, signedMoney } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { isZero } from '../production-payroll/Amount';
import { useReferences, type EnumName } from '../references/ReferencesContext';
import {
  stateKey,
  statementsApi,
  type Discrepancy,
  type Statement,
} from './api';
import { CorrectionDialog } from './CorrectionDialog';

const REASON: Record<Discrepancy['reason'], string> = {
  AMOUNT_CHANGED: 'Данные изменились после утверждения',
  NO_BASIS: 'Основания больше нет',
  MONTH_LOCKED: 'Появилось после утверждения',
  CARRYOVER: 'Следующий месяц утверждён с другим остатком',
};

const columns = (
  label: (name: EnumName, code: string) => string,
  onCorrect: (row: Discrepancy) => void,
): Column<Discrepancy>[] => [
  {
    key: 'line',
    header: 'Строка',
    render: ({ recipient, project, kind, workMonth }) => (
      <>
        {recipient.name}
        <div className="muted-line">
          {[label('accrualKind', kind), project?.name, formatMonth(workMonth)]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </>
    ),
  },
  {
    key: 'reason',
    header: 'Причина',
    render: ({ reason, gaps }) => (
      <>
        {REASON[reason]}
        {gaps.map((gap) => (
          <div key={gap} className="muted-line">
            {label('accrualBlocker', gap)}
          </div>
        ))}
      </>
    ),
  },
  {
    key: 'approved',
    header: 'Утверждено',
    align: 'end',
    render: ({ approved }) => formatMoney(approved),
  },
  {
    key: 'calculated',
    header: 'По новым данным',
    align: 'end',
    render: ({ calculated, corrected }) => (
      <>
        {calculated === null ? 'не посчитать' : formatMoney(calculated)}
        {!isZero(corrected) && (
          <div className="muted-line">
            уже исправлено {signedMoney(corrected)}
          </div>
        )}
      </>
    ),
  },
  {
    key: 'difference',
    header: 'Осталось исправить',
    align: 'end',
    render: (row) => (
      <>
        <strong>
          {row.difference === null ? '—' : signedMoney(row.difference)}
        </strong>
        {row.canCorrect && (
          <div>
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Исправить: ${row.recipient.name}`}
              onClick={() => {
                onCorrect(row);
              }}
            >
              Исправить
            </Button>
          </div>
        )}
      </>
    ),
  },
];

/**
 * Расхождения утверждённой ведомости с новыми данными (ТЗ 3.3 §4): она остаётся прежней, разницу
 * закрывает поправка в открытом месяце.
 */
export function Discrepancies({ statement }: { statement: Statement }) {
  const { label } = useReferences();
  const [opened, setOpened] = useState<Discrepancy>();
  const { count, difference, unresolvedCount } = statement.discrepancies;
  const list = usePagedQuery(
    [...stateKey(statement), 'discrepancies', count, difference],
    (page, signal) => statementsApi.discrepancies(statement.id, page, signal),
    { sensitive: true },
  );
  const { employees, partners } = statement.totals;
  const hasRemainders = !isZero(sum([employees.future, partners.future]));
  if (count === 0) return null;
  if (list.error) return <ProtectedError error={list.error} />;
  return (
    <section className="report-table" aria-label="Расхождения">
      <h3>Расхождения после утверждения: {count}</h3>
      <p className="hint">
        Утверждённые суммы не меняются
        {!isZero(difference) &&
          `, разницу ${signedMoney(difference)} закрывает поправка в открытом месяце`}
        .
        {hasRemainders &&
          ' Ставка за период показана целиком, вместе с остатком следующих месяцев.'}
        {unresolvedCount > 0 &&
          ` Строк, которым не хватает данных: ${String(unresolvedCount)}.`}
      </p>
      <DataTable
        label="Расхождения с утверждённой ведомостью"
        rows={list.items}
        rowKey={({ key }) => key}
        loading={list.isPending}
        columns={columns(label, setOpened)}
        empty={<p className="hint">Расхождений нет.</p>}
        footer={
          <LoadMore
            shown={list.items.length}
            total={list.total}
            onClick={list.loadMore}
          />
        }
      />
      {opened?.difference && (
        <CorrectionDialog
          statementId={statement.id}
          row={{ ...opened, difference: opened.difference }}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
    </section>
  );
}
