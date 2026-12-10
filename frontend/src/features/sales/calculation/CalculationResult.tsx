import type { CalculationResultResponse } from '../../../shared/api/schema';
import { multiply } from '../../../shared/lib/decimal';
import { formatMoney, formatQuantity } from '../../../shared/lib/format';

type Totals = NonNullable<CalculationResultResponse['totals']>;
const ROWS: readonly [keyof Totals, string][] = [
  ['price', 'Цена для клиента'],
  ['fotTotal', 'ФОТ команды'],
  ['taxAmount', 'Налог'],
  ['marginBeforeAdmin', 'Маржа до адм. расходов'],
  ['adminShare', 'Доля адм. расходов'],
  ['costTotal', 'Себестоимость'],
  ['margin', 'Чистая маржа'],
];

/**
 * Итоги расчёта от сервера. Ставки строк и финансовый профиль сервер отдаёт только тем,
 * кому они разрешены; для остальных эти поля пустые и не показываются.
 */
export function CalculationResult({
  result,
}: {
  result: CalculationResultResponse;
}) {
  const { totals } = result;
  const details = result.lines.filter((line) => line.lineTotal !== null);
  return (
    <div className="calc-result" aria-live="polite">
      {result.problems.length > 0 && (
        <div className="error-banner" role="status">
          <strong>Расчёт неполный — зафиксировать нельзя:</strong>
          <ul className="calc-problems">
            {result.problems.map((p, i) => (
              <li key={`${p.code}-${String(i)}`}>
                {p.roleName ? `${p.roleName}: ` : ''}
                {p.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.negativeMargin && (
        <div className="warning-banner" role="status">
          Маржа отрицательная: проект убыточен при этой цене.
        </div>
      )}
      {totals && (
        <dl className="detail-grid calc-totals">
          {ROWS.map(([key, title]) => (
            <div key={key}>
              <dt>{title}</dt>
              <dd>{formatMoney(totals[key] ?? '0')}</dd>
            </div>
          ))}
          <div>
            <dt>Маржинальность</dt>
            <dd>{totals.marginPct.replace('.', ',')}%</dd>
          </div>
          <div>
            <dt>Цена без убытка</dt>
            <dd>
              {totals.breakEvenPrice
                ? formatMoney(totals.breakEvenPrice)
                : 'Рассчитать нельзя'}
            </dd>
          </div>
        </dl>
      )}
      <p className="hint">Мотивация РОП: {result.motivation.message}</p>
      {details.length > 0 && (
        <div className="calc-table-scroll">
          <table className="data-table calc-lines">
            <thead>
              <tr>
                <th>Роль</th>
                <th>Оклад / проектов</th>
                <th>Ставка за проект</th>
                <th>ФОТ проекта</th>
              </tr>
            </thead>
            <tbody>
              {details.map((line, i) => (
                <tr
                  key={`${line.projectRoleId}-${String(i)}`}
                  className={line.participates ? undefined : 'muted-line'}
                >
                  <td>
                    {line.roleName}
                    {line.participates ? '' : ' (исключена)'}
                  </td>
                  <td>
                    {line.salary && line.salary !== '0.00'
                      ? `${formatMoney(line.salary)} / ${line.plannedProjects ?? ''}`
                      : '—'}
                  </td>
                  <td>{formatMoney(line.ratePerProject ?? '0')}</td>
                  <td>{formatMoney(line.lineTotal ?? '0')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.profile && (
        <p className="hint">
          Профиль: {result.profile.plannedProjectsCount} проектов ×{' '}
          {formatMoney(result.profile.avgAgencyCheck)} ={' '}
          {formatMoney(result.profile.plannedRevenue)}; налог{' '}
          {formatQuantity(multiply(result.profile.taxRate, '100'))}%; адм.
          расходы {formatMoney(result.profile.adminExpensesTotal)} в месяц.
        </p>
      )}
    </div>
  );
}
