import { useQuery } from '@tanstack/react-query';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatMoney, signedMoney } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { ProtectedError } from '../../shared/ui/QueryState';
import { useReferences } from '../references/ReferencesContext';
import { accrualsApi, type AccrualFilter, type Comparison } from './api';
import { formatMonth } from './format';

type Row = Comparison['total'] & {
  key: string;
  /** null — строка «Итого» */
  kind: Comparison['rows'][number]['kind'] | null;
};

/**
 * Сравнение месяца с другим по видам начислений (ТЗ финансов §3, P1): фильтры и область —
 * те же, что у реестра. Отменённые строки не считаются, если их не выбрали фильтром.
 */
export function MonthComparison({
  filter,
  baseMonth,
}: {
  filter: AccrualFilter & { accrualMonth: string };
  baseMonth: string;
}) {
  const { label } = useReferences();
  const { accrualMonth: month, ...rest } = filter;
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...accrualsApi.key, 'comparison', filter, baseMonth],
    queryFn: ({ signal }) =>
      accrualsApi.comparison({ ...rest, month, baseMonth }, signal),
  });
  if (query.error) return <ProtectedError error={query.error} />;
  const data = query.data;
  const rows: Row[] = data
    ? [
        ...data.rows.map((row) => ({ ...row, key: row.kind })),
        { ...data.total, kind: null, key: 'TOTAL' },
      ]
    : [];
  return (
    <DataTable
      label={`Сравнение с месяцем ${formatMonth(baseMonth)}`}
      rows={data && data.rows.length > 0 ? rows : []}
      rowKey={(row) => row.key}
      loading={query.isPending}
      empty={<p className="hint">В обоих месяцах начислений нет</p>}
      columns={[
        {
          key: 'kind',
          header: 'Вид',
          render: (row) =>
            row.kind ? label('accrualKind', row.kind) : <strong>Итого</strong>,
        },
        {
          key: 'base',
          header: formatMonth(baseMonth),
          align: 'end',
          render: (row) =>
            `${formatMoney(row.baseAmountKzt)} · ${row.baseCount} стр.`,
        },
        {
          key: 'current',
          header: formatMonth(month),
          align: 'end',
          render: (row) => `${formatMoney(row.amountKzt)} · ${row.count} стр.`,
        },
        {
          key: 'delta',
          header: 'Разница',
          align: 'end',
          render: (row) => signedMoney(row.deltaKzt),
        },
      ]}
    />
  );
}
