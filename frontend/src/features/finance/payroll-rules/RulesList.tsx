import { useReferences } from '../../references/ReferencesContext';
import type { PayrollRules } from './api';
import { changedRules, ruleRows } from './model';

/** Все правила набора. */
export function RulesList({ rules }: { rules: PayrollRules }) {
  const { label } = useReferences();
  return (
    <dl className="detail-grid">
      {ruleRows(rules, label).map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Только отличия черновика от правил, которые действуют в его месяце. */
export function RulesChanges({
  before,
  after,
}: {
  before: PayrollRules;
  after: PayrollRules;
}) {
  const { label } = useReferences();
  const changes = changedRules(ruleRows(before, label), ruleRows(after, label));
  if (changes.length === 0)
    return (
      <p className="muted-line">Правила совпадают с действующими сейчас.</p>
    );
  return (
    <dl className="detail-grid" aria-label="Что изменится">
      {changes.map((change) => (
        <div key={change.label}>
          <dt>{change.label}</dt>
          <dd>
            {change.value}
            <div className="muted-line">Сейчас: {change.before}</div>
          </dd>
        </div>
      ))}
    </dl>
  );
}
