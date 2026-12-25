import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatMoney, signedMoney } from '../../shared/lib/format';
import { paymentTermsLink } from '../compensation/useTermFilter';
import { projectLink } from '../projects/period';
import { GAP_SOURCE } from '../projects/team/payrollGaps';
import { useReferences } from '../references/ReferencesContext';
import type { BasisLine } from './api';
import { explainBasis, lineTitle } from './explain';
import { lineFix, PLACE, type FixAccess, type LineDialog } from './lineFix';
import { LineStateBadge } from './LineState';

type Open = (dialog: LineDialog) => void;

/** У поправки знак важнее всего: «+» и «−» видны до раскрытия. */
const lineAmount = ({ kind, amount }: BasisLine) =>
  (kind === 'ADJUSTMENT' ? signedMoney : formatMoney)(amount ?? '0');

/**
 * Строка с основанием: сумма, причина пропуска с местом исправления, объяснение словами и
 * ссылки на доступные источники. Общая для расчёта и ведомости.
 */
export function LineDetails({
  line,
  place,
  isOpen,
  access,
  badges,
  notes,
  result,
  onDialog,
  children,
}: {
  line: BasisLine;
  /** Проект и роль, если экран не группирует строки по ним */
  place?: string;
  isOpen: boolean;
  access: FixAccess;
  /** Рядом с суммой */
  badges?: ReactNode;
  /** Над объяснением: то, что важнее самого расчёта */
  notes?: ReactNode;
  /** Как назвать сумму в объяснении: по умолчанию «Начислено» */
  result?: string;
  onDialog: Open;
  /** Под источниками: дополнение экрана и действия */
  children?: ReactNode;
}) {
  const { label } = useReferences();
  return (
    <details className="disclosure payroll-line" open={isOpen}>
      <summary>
        <span className="payroll-line-title">
          {lineTitle(line, label)}
          {place && <small className="muted-line">{place}</small>}
        </span>
        {line.state === 'CALCULATED' ? (
          <strong>{lineAmount(line)}</strong>
        ) : (
          <LineStateBadge state={line.state} />
        )}
        {badges}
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
      {notes}
      <p>{explainBasis(line, label, result).join(' ')}</p>
      <LineSources line={line} directionId={access.directionId} />
      {children}
    </details>
  );
}

function GapRow({
  gap,
  line,
  access,
  onDialog,
}: {
  gap: BasisLine['gaps'][number];
  line: BasisLine;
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
  line: BasisLine;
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
