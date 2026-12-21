import { formatDate, formatMoney } from '../../../shared/lib/format';
import { COMPONENT, ZERO_REASON, issueLabel } from '../labels';
import type { StatementRow } from './api';

/**
 * Строка сотрудника с разворотом (ТЗ 2.3–2.4 §5): роли и проекты, дни, доли, условия,
 * компоненты с причиной каждого нуля, переносы и связанные корректировки.
 */
export function StatementRowDetails({ row }: { row: StatementRow }) {
  return (
    <details className="disclosure">
      <summary>{row.employeeName}</summary>
      {row.salaryProjectCount !== null && row.salary !== '0' && (
        <p className="muted-line">
          Оклад тимлида {formatMoney(row.salary)} — проектов в месяце:{' '}
          {row.salaryProjectCount}
        </p>
      )}
      {row.roles.map((role) => (
        <div key={role.projectRoleId}>
          <strong>{role.roleName}</strong>
          <ul className="plain-list">
            {role.projects.map((p) => (
              <li key={p.periodId}>
                <span>
                  {p.projectName}: период {formatDate(p.periodStartsOn)} —{' '}
                  {formatDate(p.periodEndsOn)}, за полный период{' '}
                  {formatMoney(p.fullAmount)}
                  {p.rateGrade && `, грейд ${p.rateGrade}`}, доля{' '}
                  {p.sharePercent} %
                </span>
                <span className="muted-line">
                  {p.components
                    .map(
                      (c) =>
                        `${COMPONENT[c.code] ?? c.code} ${c.amount === null ? '—' : formatMoney(c.amount)}${c.zeroReason ? ` (${ZERO_REASON[c.zeroReason] ?? c.zeroReason})` : ''}`,
                    )
                    .join(' + ')}
                </span>
                {p.parts.map((part) => (
                  <span className="muted-line" key={part.month}>
                    {formatDate(part.month).slice(3)}: {part.days} из{' '}
                    {part.periodDays} раб. дн. ({formatDate(part.from)} —{' '}
                    {formatDate(part.to)}) — {formatMoney(part.amount)}
                    {part.carried && ' · закреплено переносом'}
                    {!part.current && ' · будущий месяц'}
                  </span>
                ))}
                {p.issueCodes.length > 0 && (
                  <span className="muted-line">
                    {p.issueCodes.map(issueLabel).join('; ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {row.adjustmentRows.length > 0 && (
        <ul className="plain-list">
          {row.adjustmentRows.map((a) => (
            <li key={a.id}>
              <span>
                {a.kind === 'PENALTY' ? 'Штраф' : 'Корректировка'}{' '}
                {formatMoney(a.amount)} — {a.reason}
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
