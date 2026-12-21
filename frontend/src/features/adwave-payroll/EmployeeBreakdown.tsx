import { useQuery } from '@tanstack/react-query';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate, formatMoney } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { payrollApi, type EmployeeDetail } from './api';
import { Issues } from './Issues';
import { COMPONENT, ZERO_REASON } from './labels';

type Item = EmployeeDetail['items'][number];
type Component = {
  code: string;
  amount: string | null;
  coefficient: string;
  base: string | null;
  zeroReason?: string;
  issue?: string;
};

/**
 * Расшифровка суммы сотрудника: из чего сложилось начисление за полный период и как оно
 * разделено по рабочим дням и месяцам. Каждый ноль объяснён.
 */
export function EmployeeBreakdown({
  runId,
  employeeId,
  onClose,
}: {
  runId: string;
  employeeId: string;
  onClose: () => void;
}) {
  const detail = useQuery({
    ...SENSITIVE,
    queryKey: ['adwave-payroll', 'detail', runId, employeeId],
    queryFn: ({ signal }) => payrollApi.employee(runId, employeeId, signal),
  });
  const data = detail.data;
  return (
    <Modal title={data ? data.employeeName : 'Расшифровка'} onClose={onClose}>
      <ErrorBanner error={detail.error} />
      {!data ? (
        detail.isPending && <Loading />
      ) : (
        <>
          <p>
            Итог месяца:{' '}
            <strong>{formatMoney(data.totals.monthTotalRounded)}</strong>
            {' · '}к выплате с остатком:{' '}
            <strong>{formatMoney(data.totals.preliminaryRounded)}</strong>
          </p>
          {data.issues.length > 0 && (
            <Issues issues={data.issues} title="Не хватает данных" />
          )}
          {data.items.map((item) => (
            <ItemBlock
              key={`${item.periodId}-${item.assignmentId}`}
              item={item}
            />
          ))}
          {data.salary && (
            <section className="card-section">
              <h3>Оклад тимлида</h3>
              <p>
                {salaryText(
                  data.salary as { amount: string; projectIds: string[] },
                )}
              </p>
            </section>
          )}
          {data.adjustments.length > 0 && (
            <section className="card-section">
              <h3>Поправки и штрафы</h3>
              <ul className="plain-list">
                {data.adjustments.map((a) => (
                  <li key={a.id}>
                    <span>
                      {a.kind === 'PENALTY' ? 'Штраф' : 'Поправка'} — {a.reason}
                    </span>
                    <strong>
                      {a.kind === 'PENALTY'
                        ? `−${formatMoney(a.amount)}`
                        : formatMoney(a.amount)}
                    </strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Modal>
  );
}

function ItemBlock({ item }: { item: Item }) {
  const components = item.components as unknown as Component[];
  const known = components.filter((c) => c.amount !== null && c.amount !== '0');
  const formula = known
    .map(
      (c) => `${COMPONENT[c.code] ?? c.code} ${formatMoney(c.amount ?? '0')}`,
    )
    .join(' + ');
  return (
    <section className="card-section">
      <h3>
        {item.projectName} · {item.roleName}
      </h3>
      <p className="muted-line">
        Период {formatDate(item.periodStartsOn)} —{' '}
        {formatDate(item.periodEndsOn)}
      </p>
      <p>
        {formula || 'Компонентов нет'} ={' '}
        <strong>{formatMoney(item.fullAmount ?? '0')}</strong> за полный период
      </p>
      <ul className="plain-list">
        {item.parts.map((p) => (
          <li key={p.month}>
            <span>
              {formatMonth(p.month)}: {p.days} из {p.periodDays} рабочих дней
              {p.sharePercent !== '100' && p.sharePercent !== '100.0000'
                ? `, доля ${p.sharePercent} %`
                : ''}
            </span>
            <strong>{formatMoney(p.rounded)}</strong>
          </li>
        ))}
      </ul>
      {components.some((c) => c.zeroReason || c.issue) && (
        <details className="disclosure">
          <summary>Почему некоторые части — ноль</summary>
          <ul className="plain-list">
            {components
              .filter((c) => c.zeroReason || c.issue)
              .map((c) => (
                <li key={c.code}>
                  <span>{COMPONENT[c.code] ?? c.code}</span>
                  <span className="muted-line">
                    {c.zeroReason
                      ? (ZERO_REASON[c.zeroReason] ?? c.zeroReason)
                      : 'нужно уточнить'}
                  </span>
                </li>
              ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function salaryText(salary: { amount: string; projectIds: string[] }) {
  if (salary.projectIds.length === 0)
    return 'Проектов в месяце нет — оклад не начислен.';
  return `${formatMoney(salary.amount)} за ${salary.projectIds.length} проект(ов) в месяце, один раз на месяц.`;
}
