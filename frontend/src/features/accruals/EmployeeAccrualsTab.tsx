import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { Section } from '../projects/card/Section';
import { useReferences } from '../references/ReferencesContext';
import { employeeAccrualsApi, type EmployeeAccrualGroup } from './api';
import { AccrualStatus, formatMonth } from './format';

/**
 * Начисления в карточке сотрудника (ТЗ финансов §7): по месяцам, проектам, видам и
 * статусам. Видны все или только свои — решает область права accrual.read.
 */
export function EmployeeAccrualsTab({ employeeId }: { employeeId: string }) {
  const { label } = useReferences();
  const list = usePagedQuery(
    employeeAccrualsApi.key(employeeId),
    (page, signal) => employeeAccrualsApi.list(employeeId, page, signal),
    { sensitive: true },
  );
  return (
    <Section id="employee-accruals" title="Начисления">
      <ProtectedError error={list.error} />
      {!list.error && (
        <DataTable<EmployeeAccrualGroup>
          label="Начисления сотрудника"
          rows={list.items}
          rowKey={(row) =>
            `${row.accrualMonth}:${row.projectId ?? ''}:${row.kind}:${row.status}`
          }
          loading={list.isPending}
          empty={
            <EmptyState
              title="Начислений нет"
              description="Строки появятся после приёмки задач и расчёта месяца."
            />
          }
          columns={[
            {
              key: 'month',
              header: 'Месяц',
              render: (row) => formatMonth(row.accrualMonth),
            },
            {
              key: 'project',
              header: 'Проект',
              render: (row) => row.projectName ?? '—',
            },
            {
              key: 'kind',
              header: 'Вид',
              render: (row) => label('accrualKind', row.kind),
            },
            {
              key: 'status',
              header: 'Статус',
              render: (row) => <AccrualStatus status={row.status} />,
            },
            {
              key: 'count',
              header: 'Строк',
              align: 'end',
              render: (row) => row.count,
            },
            {
              key: 'amount',
              header: 'Сумма',
              align: 'end',
              render: (row) => formatMoney(row.amountKzt),
            },
          ]}
          footer={
            <LoadMore
              shown={list.items.length}
              total={list.total}
              onClick={list.loadMore}
            />
          }
        />
      )}
    </Section>
  );
}
