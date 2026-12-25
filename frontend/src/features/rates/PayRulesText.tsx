import { StatusBadge } from '../../shared/ui/Feedback';
import { useReferences } from '../references/ReferencesContext';
import { missingRules, rulesText, type SavedPayRules } from './payRules';

/** Правила ставки и то, чего не хватает для расчёта. */
export function PayRulesText({ rules }: { rules: SavedPayRules }) {
  const { label } = useReferences();
  const text = rulesText(rules, label);
  const missing = missingRules(rules);
  return (
    <>
      {text && <div className="muted-line">{text}</div>}
      {missing.length > 0 && (
        <div>
          <StatusBadge tone="warning">Требует уточнения</StatusBadge>{' '}
          {missing.join(', ')}
        </div>
      )}
    </>
  );
}
