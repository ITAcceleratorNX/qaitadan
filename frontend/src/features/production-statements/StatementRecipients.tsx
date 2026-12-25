import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney, signedMoney } from '../../shared/lib/format';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { amountOrDash, isZero } from '../production-payroll/Amount';
import {
  statementsApi,
  versionKey,
  type StatementFilter,
  type StatementRecipient,
  type VersionRef,
} from './api';

type Row = StatementRecipient;

/** Из чего сложилось начисление: только ненулевые части. */
const parts = (row: Row) =>
  [
    ['оклад', row.salary],
    ['проекты', row.projectRate],
    ['сдельно', row.pieces],
    ['комиссия', row.commission],
  ]
    .filter(([, amount]) => !isZero(amount ?? '0'))
    .map(([name, amount]) => `${name ?? ''} ${formatMoney(amount ?? '0')}`)
    .concat(
      isZero(row.adjustments) ? [] : `поправки ${signedMoney(row.adjustments)}`,
    );

const columns = (onOpen: ((row: Row) => void) | undefined): Column<Row>[] => [
  {
    key: 'recipient',
    header: 'Получатель',
    render: (row) =>
      onOpen ? (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            onOpen(row);
          }}
        >
          {row.employeeName}
        </button>
      ) : (
        row.employeeName
      ),
  },
  {
    key: 'accrued',
    header: 'Начислено',
    align: 'end',
    render: (row) => (
      <>
        {amountOrDash(row.accrued)}
        {parts(row).length > 1 && (
          <div className="muted-line">{parts(row).join(' · ')}</div>
        )}
      </>
    ),
  },
  {
    key: 'incoming',
    header: 'Входящий остаток',
    align: 'end',
    render: (row) => amountOrDash(row.incoming),
  },
  {
    key: 'payable',
    header: 'К выплате',
    align: 'end',
    render: (row) => <strong>{formatMoney(row.payable)}</strong>,
  },
  {
    key: 'future',
    header: 'Будущий остаток',
    align: 'end',
    render: (row) => amountOrDash(row.future),
  },
  {
    key: 'notes',
    header: 'Замечания',
    render: (row) => <Notes row={row} />,
  },
];

function Notes({ row }: { row: Row }) {
  const notes = [
    ['warning', 'Замечаний', row.issueCount],
    ['info', 'Ждут события', row.awaitingCount],
    ['neutral', 'Учтены отдельно', row.separateCount],
  ] as const;
  const shown = notes.filter(([, , count]) => count > 0);
  if (shown.length === 0) return <span className="muted-line">—</span>;
  return (
    <div className="chip-list">
      {shown.map(([tone, text, count]) => (
        <StatusBadge key={text} tone={tone}>
          {text}: {count}
        </StatusBadge>
      ))}
    </div>
  );
}

/** Одна строка на получателя. Сотрудники и партнёры — две отдельные таблицы. */
export function StatementRecipients({
  title,
  type,
  version,
  filter,
  onOpen,
}: {
  title: string;
  type: Row['recipientType'];
  version: VersionRef;
  filter: StatementFilter;
  /** Нет права на основания — имя не открывает расшифровку */
  onOpen: ((row: Row) => void) | undefined;
}) {
  const own = { ...filter, recipientType: type };
  const list = usePagedQuery(
    [...versionKey(version), 'recipients', own],
    (page, signal) =>
      statementsApi.recipients(version, { ...own, ...page }, signal),
    { sensitive: true },
  );
  if (list.error) return <ProtectedError error={list.error} />;
  return (
    <section className="report-table" aria-label={title}>
      <h3>{title}</h3>
      <DataTable
        label={`${title}: ведомость`}
        rows={list.items}
        rowKey={(row) => row.employeeId}
        loading={list.isPending}
        columns={columns(onOpen)}
        empty={<p className="hint">По выбранным фильтрам никого нет.</p>}
        footer={
          <LoadMore
            shown={list.items.length}
            total={list.total}
            onClick={list.loadMore}
          />
        }
      />
    </section>
  );
}
