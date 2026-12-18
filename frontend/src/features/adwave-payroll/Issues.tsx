import type { PayrollIssue } from './api';
import { ACTION, issueLabel } from './labels';

/** Пропуски расчёта одной строкой сверху; список — по требованию. */
export function Issues({
  issues,
  title,
}: {
  issues: PayrollIssue[];
  title: string;
}) {
  if (issues.length === 0)
    return <p className="hint">{title}: данных достаточно для расчёта.</p>;
  return (
    <div className="hint is-warning">
      <strong>
        {title}: требуют уточнения — {issues.length}
      </strong>
      <details className="disclosure">
        <summary>Показать</summary>
        <ul className="plain-list">
          {issues.map((issue, index) => (
            <li key={`${issue.code}-${String(index)}`}>
              <span>{issueLabel(issue.code)}</span>
              {issue.action && (
                <span className="muted-line">
                  {ACTION[issue.action] ?? issue.action}
                </span>
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
