import { Link } from 'react-router-dom';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney, signedMoney } from '../../shared/lib/format';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { statementLink } from '../production-payroll/links';
import { stateKey, statementsApi, type Remainder, type Statement } from './api';

const STATE: Record<Remainder['state'], { text: string; tone: Tone }> = {
  RECORDED: { text: 'Передан', tone: 'success' },
  NEW: { text: 'Передаст закрытие месяца', tone: 'neutral' },
  COUNTED: { text: 'Уже учтён', tone: 'success' },
  MISMATCH: { text: 'Сумма другая', tone: 'danger' },
};

const columns = (directionId: string): Column<Remainder>[] => [
  {
    key: 'recipient',
    header: 'Получатель',
    render: ({ recipient, project }) => (
      <>
        {recipient.name}
        {project && <div className="muted-line">{project.name}</div>}
      </>
    ),
  },
  {
    key: 'month',
    header: 'Куда войдёт',
    render: ({ targetMonth }) => (
      <Link to={statementLink(directionId, targetMonth)}>
        {formatMonth(targetMonth)}
      </Link>
    ),
  },
  {
    key: 'amount',
    header: 'Сумма',
    align: 'end',
    render: ({ amount, isAmountFixed }) => (
      <>
        {formatMoney(amount)}
        {!isAmountFixed && (
          <div className="muted-line">пересчитается по проценту</div>
        )}
      </>
    ),
  },
  {
    key: 'state',
    header: 'Состояние',
    render: ({ state, target, difference }) => (
      <>
        <StatusBadge tone={STATE[state].tone}>{STATE[state].text}</StatusBadge>
        {state === 'MISMATCH' && (
          <div className="muted-line">
            {target?.amount
              ? `в той ведомости ${formatMoney(target.amount)}, `
              : 'в той ведомости строки нет, '}
            нужна поправка {signedMoney(difference)}
          </div>
        )}
      </>
    ),
  },
];

/** Части ставок, которые войдут в следующие месяцы, и что с ними уже произошло (ТЗ 3.3 §4). */
export function Remainders({ statement }: { statement: Statement }) {
  const list = usePagedQuery(
    [...stateKey(statement), 'remainders', statement.revision],
    (page, signal) => statementsApi.remainders(statement.id, page, signal),
    { sensitive: true },
  );
  if (list.error) return <ProtectedError error={list.error} />;
  return (
    <DataTable
      label="Остатки следующих месяцев"
      rows={list.items}
      rowKey={({ key }) => key}
      loading={list.isPending}
      columns={columns(statement.directionId)}
      empty={<p className="hint">Остатков нет.</p>}
      footer={
        <LoadMore
          shown={list.items.length}
          total={list.total}
          onClick={list.loadMore}
        />
      }
    />
  );
}
