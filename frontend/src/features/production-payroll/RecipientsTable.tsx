import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { signedMoney } from '../../shared/lib/format';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { amountOrDash, isZero } from './Amount';
import {
  productionPayrollApi,
  runKey,
  type Recipient,
  type RegistryFilter,
} from './api';
import { calculatedTotal, RecipientStatus } from './LineState';

const columns = (
  hasSalary: boolean,
  onOpen: ((row: Recipient) => void) | undefined,
): Column<Recipient>[] => [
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
  ...(hasSalary
    ? [
        {
          key: 'salary',
          header: 'Оклад',
          align: 'end' as const,
          render: (row: Recipient) => (
            <>
              {amountOrDash(row.salary)}
              {row.isSalaryShared && !isZero(row.salary) && (
                <div className="muted-line">общий с другим направлением</div>
              )}
            </>
          ),
        },
      ]
    : []),
  {
    key: 'projects',
    header: 'Проекты',
    align: 'end',
    render: (row) => amountOrDash(row.projectRate),
  },
  {
    key: 'pieces',
    header: 'Сдельно',
    align: 'end',
    render: (row) => amountOrDash(row.pieces),
  },
  {
    key: 'commission',
    header: 'Комиссия',
    align: 'end',
    render: (row) => amountOrDash(row.commission),
  },
  {
    key: 'adjustments',
    header: 'Поправки',
    align: 'end',
    render: (row) =>
      isZero(row.adjustments)
        ? amountOrDash(row.adjustments)
        : signedMoney(row.adjustments),
  },
  {
    key: 'total',
    header: 'Рассчитано',
    align: 'end',
    render: (row) => (
      <>
        <strong>{calculatedTotal(row)}</strong>
        {row.change !== null && !isZero(row.change) && (
          <div className="muted-line">
            <span className="visually-hidden">Изменение: </span>
            {signedMoney(row.change)}
          </div>
        )}
        {!row.isComplete && <div className="muted-line">неполный итог</div>}
      </>
    ),
  },
  {
    key: 'status',
    header: 'Статус',
    render: (row) => <RecipientStatus row={row} />,
  },
];

/** Одна строка на получателя. Сотрудники и партнёры — две отдельные таблицы. */
export function RecipientsTable({
  title,
  type,
  runId,
  filter,
  onOpen,
}: {
  title: string;
  type: Recipient['recipientType'];
  runId: string;
  filter: RegistryFilter;
  /** Нет права на основания — имя не открывает расшифровку */
  onOpen: ((row: Recipient) => void) | undefined;
}) {
  const own = { ...filter, recipientType: type };
  const list = usePagedQuery(
    [...runKey(runId), 'recipients', own],
    (page, signal) =>
      productionPayrollApi.recipients(runId, { ...own, ...page }, signal),
    { sensitive: true },
  );
  if (list.error) return <ProtectedError error={list.error} />;
  return (
    <section className="report-table" aria-label={title}>
      <h3>{title}</h3>
      <DataTable
        label={`${title}: начисления`}
        rows={list.items}
        rowKey={(row) => row.employeeId}
        loading={list.isPending}
        columns={columns(filter.projectId === undefined, onOpen)}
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
