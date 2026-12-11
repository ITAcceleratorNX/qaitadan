import { useQuery } from '@tanstack/react-query';
import { signedMoney } from '../../shared/lib/format';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { Detail, formatMonth } from '../accruals/format';
import { useReferences } from '../references/ReferencesContext';
import { economicsApi, type EconomicsDetail } from './api';
import { ActualState, money, NotCalculatedReasons, percent } from './format';

type Fot = NonNullable<EconomicsDetail['fot']>[number];
type Share = NonNullable<EconomicsDetail['salaryShares']>[number];

/** План, расчётный факт и отклонение периода; разбивка ФОТ — только с правом на основания. */
function Breakdown({ economics }: { economics: EconomicsDetail }) {
  const { label } = useReferences();
  if (!economics.fot) return null;
  return (
    <>
      <h3>ФОТ по сотрудникам</h3>
      <DataTable<Fot>
        label="ФОТ по сотрудникам"
        rows={economics.fot}
        rowKey={(row) => `${row.employeeId}:${row.kind}:${row.status}`}
        empty={<p className="hint">Начислений по периоду ещё нет.</p>}
        columns={[
          {
            key: 'employee',
            header: 'Сотрудник',
            render: (row) => row.employeeName,
          },
          {
            key: 'kind',
            header: 'Вид',
            render: (row) => label('accrualKind', row.kind),
          },
          {
            key: 'status',
            header: 'Статус',
            render: (row) => label('accrualStatus', row.status),
          },
          {
            key: 'amount',
            header: 'Сумма',
            align: 'end',
            render: (row) => money(row.amountKzt),
          },
        ]}
      />
      {economics.salaryShares && economics.salaryShares.length > 0 && (
        <>
          <h3>Доля окладов</h3>
          <DataTable<Share>
            label="Доля окладов"
            rows={economics.salaryShares}
            rowKey={(row) => `${row.employeeId}:${row.month}`}
            empty={null}
            columns={[
              {
                key: 'employee',
                header: 'Сотрудник',
                render: (row) => row.employeeName,
              },
              {
                key: 'month',
                header: 'Месяц',
                render: (row) => formatMonth(row.month),
              },
              {
                key: 'salary',
                header: 'Оклад',
                align: 'end',
                render: (row) => money(row.salaryKzt),
              },
              {
                key: 'projects',
                header: 'Проектов в плане',
                align: 'end',
                render: (row) => row.plannedProjects ?? '—',
              },
            ]}
          />
        </>
      )}
    </>
  );
}

export function EconomicsDetailsModal({
  periodId,
  onClose,
}: {
  periodId: string;
  onClose: () => void;
}) {
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...economicsApi.key, 'detail', periodId],
    queryFn: ({ signal }) => economicsApi.get(periodId, signal),
  });
  const economics = query.data;
  return (
    <Modal
      title={
        economics
          ? `${economics.projectName}, период ${String(economics.seqNo)}`
          : 'Экономика периода'
      }
      onClose={onClose}
    >
      {query.isPending ? (
        <Loading />
      ) : !economics ? (
        <ProtectedError error={query.error} />
      ) : (
        <>
          <p className="hint">
            {formatDate(economics.startsOn)} — {formatDate(economics.endsOn)}.
            Маржа модельная: ФОТ, налог и административная доля по финансовому
            профилю, а не бухгалтерская прибыль.
          </p>
          <dl className="detail-grid" aria-label="План">
            <Detail label="Чек по договору">{money(economics.checkKzt)}</Detail>
            <Detail label="ФОТ план">{money(economics.plan?.fotTotal)}</Detail>
            <Detail label="Маржа план">
              {money(economics.plan?.margin)} (
              {percent(economics.plan?.marginPct)})
            </Detail>
          </dl>
          <dl className="detail-grid" aria-label="Факт">
            <Detail label="Факт">
              <ActualState actual={economics.actual} />{' '}
              <NotCalculatedReasons actual={economics.actual} />
            </Detail>
            {economics.actual.status === 'CALCULATED' && (
              <>
                <Detail label="ФОТ факт">
                  {money(economics.actual.fotTotal)}: подтверждено{' '}
                  {money(economics.actual.fotApproved)}, предварительно{' '}
                  {money(economics.actual.fotPreliminary)}, доля окладов{' '}
                  {money(economics.actual.salaryShare)}
                </Detail>
                <Detail label="Налог и адм. доля">
                  {money(economics.actual.taxAmount)} ·{' '}
                  {money(economics.actual.adminShare)}
                </Detail>
                <Detail label="Маржа факт">
                  {money(economics.actual.margin)} (
                  {percent(economics.actual.marginPct)})
                </Detail>
              </>
            )}
            {economics.deviation && (
              <Detail label="Отклонение маржи">
                {signedMoney(economics.deviation.margin)}
              </Detail>
            )}
          </dl>
          <Breakdown economics={economics} />
        </>
      )}
    </Modal>
  );
}
