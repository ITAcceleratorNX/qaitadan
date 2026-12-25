import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney, signedMoney } from '../../shared/lib/format';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { useReferences, type EnumName } from '../references/ReferencesContext';
import {
  statementsApi,
  versionKey,
  type StatementChange,
  type VersionRef,
} from './api';

type Label = (name: EnumName, code: string) => string;
type Side = StatementChange['before'];

/** Сумма или причина, по которой её нет. Раздел нужен, только если строка перешла в другой. */
function SideText({
  side,
  other,
  label,
}: {
  side: Side;
  other: Side;
  label: Label;
}) {
  if (!side) return <span className="muted-line">—</span>;
  return (
    <>
      {side.amount === null
        ? label('payrollLineState', side.state)
        : formatMoney(side.amount)}
      {other && other.section !== side.section && (
        <div className="muted-line">
          {label('payrollStatementSection', side.section)}
        </div>
      )}
    </>
  );
}

const columns = (label: Label): Column<StatementChange>[] => [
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
    key: 'before',
    header: 'Было',
    align: 'end',
    render: ({ before, after }) => (
      <SideText side={before} other={after} label={label} />
    ),
  },
  {
    key: 'after',
    header: 'Стало',
    align: 'end',
    render: ({ before, after }) => (
      <SideText side={after} other={before} label={label} />
    ),
  },
  {
    key: 'difference',
    header: 'К выплате',
    align: 'end',
    render: ({ difference }) => signedMoney(difference),
  },
];

/**
 * Прежняя сумма, новая и разница (ТЗ 3.3 §5): с прошлой версией или с тем, что даст обновление.
 */
export function StatementChanges({
  version,
  against,
  runId,
}: {
  version: VersionRef;
  against: 'PREVIOUS' | 'RUN';
  /** Сравнение с расчётом стареет вместе с ним */
  runId?: string;
}) {
  const { label } = useReferences();
  const list = usePagedQuery(
    [...versionKey(version), 'changes', against, runId ?? null],
    (page, signal) =>
      statementsApi.changes(version, { against, ...page }, signal),
    { sensitive: true },
  );
  if (list.error) return <ProtectedError error={list.error} />;
  return (
    <DataTable
      label="Изменения ведомости"
      rows={list.items}
      rowKey={({ key }) => key}
      loading={list.isPending}
      columns={columns(label)}
      empty={<p className="hint">Суммы не изменились.</p>}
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
