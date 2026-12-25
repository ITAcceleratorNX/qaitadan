import { Link } from 'react-router-dom';
import { compare } from '../../shared/lib/decimal';
import { formatDate, formatMoney, signedMoney } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { paymentTermsLink } from '../compensation/useTermFilter';
import { projectLink } from '../projects/period';
import { GAP_SOURCE } from '../projects/team/payrollGaps';
import { useReferences } from '../references/ReferencesContext';
import type { Line } from './api';
import { divergenceText, explainLine, lineTitle } from './explain';
import { lineFix, PLACE, type FixAccess, type LineDialog } from './lineFix';
import { LineStateBadge } from './LineState';

type Open = (dialog: LineDialog) => void;

/** Строка видна сразу раскрытой, если в ней есть на что смотреть. */
const needsAttention = ({ state, diverges, change }: Line) =>
  state === 'NEEDS_CLARIFICATION' ||
  state === 'AWAITING_EVENT' ||
  diverges ||
  (change !== null && compare(change, '0') !== 0);

/** У поправки знак важнее всего: «+» и «−» видны до раскрытия. */
const lineAmount = ({ kind, amount }: Line) =>
  (kind === 'ADJUSTMENT' ? signedMoney : formatMoney)(amount ?? '0');

/**
 * Одна строка расчёта: сумма, объяснение словами, причина пропуска с местом исправления и
 * ссылки на доступные источники (ТЗ 3.2 §7).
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
  return (
    <details
      className="disclosure payroll-line"
      open={isOpen || needsAttention(line)}
    >
      <summary>
        <span className="payroll-line-title">{lineTitle(line, label)}</span>
        {line.state === 'CALCULATED' ? (
          <strong>{lineAmount(line)}</strong>
        ) : (
          <LineStateBadge state={line.state} />
        )}
        {line.diverges && <StatusBadge tone="danger">Расходится</StatusBadge>}
      </summary>
      {line.gaps.map((gap) => (
        <GapRow
          key={gap}
          gap={gap}
          line={line}
          access={access}
          onDialog={onDialog}
        />
      ))}
      {divergence && <p className="hint is-warning">{divergence}</p>}
      <p>{explainLine(line, label).join(' ')}</p>
      <LineSources line={line} directionId={access.directionId} />
      <LineActions actions={actions} onDialog={onDialog} />
    </details>
  );
}

function GapRow({
  gap,
  line,
  access,
  onDialog,
}: {
  gap: Line['gaps'][number];
  line: Line;
  access: FixAccess;
  onDialog: Open;
}) {
  const { label } = useReferences();
  const source = GAP_SOURCE[gap];
  const fix = lineFix(gap, line, access);
  return (
    <p className="hint is-warning">
      {label('accrualBlocker', gap)}.{' '}
      {source &&
        (!fix ? (
          `Где исправить: ${PLACE[source]}.`
        ) : 'to' in fix ? (
          <Link to={fix.to}>Исправить: {PLACE[source]}</Link>
        ) : (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              onDialog(fix.dialog);
            }}
          >
            Исправить: {PLACE[source]}
          </button>
        ))}
    </p>
  );
}

/** Версия условий и ссылки: только на то, что читателю открыто. */
function LineSources({
  line: { term, links, period, assignment },
  directionId,
}: {
  line: Line;
  directionId: string;
}) {
  const team =
    links.projectId && assignment
      ? projectLink(links.projectId, 'team', period?.id)
      : null;
  return (
    <>
      <div className="row-meta muted-line">
        {term && (
          <span>
            Версия условий {term.version} с {formatDate(term.validFrom)}
          </span>
        )}
        {period && (
          <span>
            Договорный период {formatDate(period.startsOn)} —{' '}
            {formatDate(period.endsOn)}
          </span>
        )}
      </div>
      {(links.taskId || team || links.termsEmployeeId) && (
        <div className="row-meta">
          {links.taskId && <Link to={`/tasks/${links.taskId}`}>Задача</Link>}
          {team && <Link to={team}>Назначение</Link>}
          {links.termsEmployeeId && (
            <Link to={paymentTermsLink(links.termsEmployeeId, directionId)}>
              Условия оплаты
            </Link>
          )}
        </div>
      )}
    </>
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
