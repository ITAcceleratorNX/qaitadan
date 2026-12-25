import { compare } from '../../shared/lib/decimal';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { useReferences } from '../references/ReferencesContext';
import type { Line } from './api';
import { changeText, divergenceText } from './explain';
import type { FixAccess, LineDialog } from './lineFix';
import { LineDetails } from './LineDetails';

type Open = (dialog: LineDialog) => void;

/** Строка видна сразу раскрытой, если в ней есть на что смотреть. */
const needsAttention = ({ state, diverges, change }: Line) =>
  state === 'NEEDS_CLARIFICATION' ||
  state === 'AWAITING_EVENT' ||
  diverges ||
  (change !== null && compare(change, '0') !== 0);

/**
 * Одна строка расчёта: основание, отличие от прежней версии и от утверждённой суммы, действия
 * месяца (ТЗ 3.2 §7).
 */
export function LineCard({
  line,
  isOpen,
  access,
  actions,
  onDialog,
}: {
  line: Line;
  isOpen: boolean;
  access: FixAccess;
  actions: LineDialog[];
  onDialog: Open;
}) {
  const { label } = useReferences();
  const divergence = divergenceText(line, label);
  const change = changeText(line, label);
  return (
    <LineDetails
      line={line}
      isOpen={isOpen || needsAttention(line)}
      access={access}
      badges={
        line.diverges && <StatusBadge tone="danger">Расходится</StatusBadge>
      }
      notes={
        <>
          {divergence && <p className="hint is-warning">{divergence}</p>}
          {change && <p>{change}</p>}
        </>
      }
      onDialog={onDialog}
    >
      <LineActions actions={actions} onDialog={onDialog} />
    </LineDetails>
  );
}

const ACTION: Record<LineDialog, string> = {
  salary: 'Внести оклад за месяц',
  commission: 'Оплата клиента и база',
  adjust: 'Внести поправку',
  cancel: 'Снять поправку',
};

function LineActions({
  actions,
  onDialog,
}: {
  actions: LineDialog[];
  onDialog: Open;
}) {
  if (actions.length === 0) return null;
  return (
    <div className="button-row">
      {actions.map((action) => (
        <Button
          key={action}
          size="sm"
          variant="secondary"
          onClick={() => {
            onDialog(action);
          }}
        >
          {ACTION[action]}
        </Button>
      ))}
    </div>
  );
}
