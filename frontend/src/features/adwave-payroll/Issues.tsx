import type { PayrollIssue } from './api';
import { ACTION, issueLabel } from './labels';

interface Group {
  key: string;
  issue: PayrollIssue;
  people: string[];
}

/**
 * Один пункт на причину и проект: «Нет решения „Начислять бонус“ — Проект: Андрей,
 * Оксана». Иначе одна и та же причина повторяется строкой на каждое участие.
 */
function group(issues: readonly PayrollIssue[]): Group[] {
  const groups = new Map<string, Group>();
  for (const issue of issues) {
    const key = `${issue.code}|${issue.projectId ?? ''}|${issue.field ?? ''}`;
    const found = groups.get(key) ?? { key, issue, people: [] };
    if (issue.employeeName && !found.people.includes(issue.employeeName))
      found.people.push(issue.employeeName);
    groups.set(key, found);
  }
  return [...groups.values()];
}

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
  const groups = group(issues);
  return (
    <div className="hint is-warning">
      <strong>
        {title}: требуют уточнения — {groups.length}
      </strong>
      <details className="disclosure">
        <summary>Показать</summary>
        <ul className="plain-list">
          {groups.map(({ key, issue, people }) => (
            <li key={key}>
              <span>
                {issueLabel(issue.code)}
                {issue.projectName && ` — ${issue.projectName}`}
              </span>
              {people.length > 0 && (
                <span className="muted-line">{people.join(', ')}</span>
              )}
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
