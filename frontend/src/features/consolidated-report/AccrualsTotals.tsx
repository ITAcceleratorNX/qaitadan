import { Link } from 'react-router-dom';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { formatMonth } from '../accruals/format';
import { STATEMENT_STATUS } from '../adwave-payroll/statements/api';
import { money } from '../project-economics/format';
import type { AccrualsSummary, PayTotals } from './api';
import { sourceStatementLink } from './links';

type Line = PayTotals & { readonly name: string };
type Group = AccrualsSummary['employees'];

/** Ведомости двух направлений и итоги: сотрудники и партнёры — раздельно (ТЗ 4.1 §3). */
export function AccrualsTotals({ head }: { head: AccrualsSummary }) {
  const names = new Map(head.directions.map((d) => [d.id, d.name]));
  const lines = ({ total, directions }: Group): Line[] => [
    ...(total ? [{ ...total, name: 'Оба направления' }] : []),
    ...directions.map((d) => ({ ...d, name: names.get(d.directionId) ?? '' })),
  ];
  const payable = head.employees.total?.payable;
  return (
    <>
      <ul className="plain-list">
        {head.directions
          .filter((d) => d.status === 'OK')
          .map((d) => (
            <li key={d.id}>
              <span>
                {d.name}:{' '}
                {d.statement ? (
                  <>
                    <Link to={sourceStatementLink(d, head.month)}>
                      ведомость за {formatMonth(head.month)}
                    </Link>{' '}
                    —{' '}
                    {(
                      STATEMENT_STATUS[d.statement.status] ?? d.statement.status
                    ).toLowerCase()}
                    , версия {d.statement.revision}
                  </>
                ) : d.runVersion ? (
                  'ведомости ещё нет, показан расчёт месяца'
                ) : (
                  'месяц ещё не рассчитан'
                )}
              </span>
            </li>
          ))}
      </ul>
      {head.statementMissing && !head.byProject && (
        <p className="hint is-warning">
          Общей суммы к выплате нет: сформированы не все ведомости месяца.
        </p>
      )}
      {!head.statementMissing && head.preliminary && !head.byProject && (
        <p className="hint">
          Итог предварительный: не все ведомости утверждены.
        </p>
      )}
      {head.conflicts > 0 && (
        <p className="hint is-warning">
          Итог к выплате неполный
          {payable &&
            `: посчитано ${String(payable.included)} из ${String(payable.total)} сотрудников`}
          . Конфликт оклада: {head.conflicts}. Причина — в строке сотрудника.
        </p>
      )}
      {head.byProject && (
        <p className="hint">
          Выбран проект: общий оклад, поправки без проекта и выплата за месяц не
          показаны.
        </p>
      )}
      {head.directions.some((d) => d.kind === 'ADWAVE' && d.statement) && (
        <p className="muted-line">
          Ведомость AdWave округлена до целых тенге, общий итог сложен из точных
          сумм — отсюда разница в тиынах.
        </p>
      )}
      <TotalsTable
        label="Итоги по сотрудникам"
        header="Сотрудники"
        lines={lines(head.employees)}
        byProject={head.byProject}
      />
      {head.partners.directions.some((d) => d.recipients > 0) && (
        <TotalsTable
          label="Итоги по партнёрам"
          header="Партнёры"
          lines={lines(head.partners)}
          byProject={head.byProject}
        />
      )}
    </>
  );
}

function TotalsTable({
  label,
  header,
  lines,
  byProject,
}: {
  label: string;
  header: string;
  lines: Line[];
  byProject: boolean;
}) {
  const amount = (
    key:
      | 'salary'
      | 'variable'
      | 'adjustments'
      | 'incoming'
      | 'payable'
      | 'future'
      | 'projectAmount',
    title: string,
  ): Column<Line> => ({
    key,
    header: title,
    align: 'end',
    render: (r) => {
      const { value, included, total } = r[key];
      const strong = key === 'payable' || key === 'projectAmount';
      return (
        <>
          {strong ? <strong>{money(value)}</strong> : money(value)}
          {value !== null && included < total && (
            <div className="muted-line">
              посчитано {included} из {total}
            </div>
          )}
        </>
      );
    },
  });
  return (
    <DataTable<Line>
      label={label}
      rows={lines}
      rowKey={(r) => r.name}
      empty={null}
      columns={[
        {
          key: 'name',
          header,
          render: (r) => (
            <>
              <strong>{r.name}</strong>
              <div className="muted-line">
                Получателей: {r.recipients}
                {r.incomplete > 0 &&
                  ` · требуют уточнения: ${String(r.incomplete)}`}
              </div>
            </>
          ),
        },
        ...(byProject ? [] : [amount('salary', 'Оклады')]),
        amount('variable', 'Переменная часть'),
        amount('adjustments', 'Поправки'),
        amount('incoming', 'Входящий остаток'),
        byProject
          ? amount('projectAmount', 'Начисления по проекту')
          : amount('payable', 'К выплате'),
        amount('future', 'Будущий остаток'),
      ]}
    />
  );
}
