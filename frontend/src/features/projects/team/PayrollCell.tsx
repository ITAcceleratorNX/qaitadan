import { Link } from 'react-router-dom';
import { StatusBadge, type Tone } from '../../../shared/ui/Feedback';
import { useReferences } from '../../references/ReferencesContext';
import type { TeamRow } from '../teamApi';
import { gapFix, type GapAccess } from './payrollGaps';

const TONE: Record<string, Tone> = {
  READY: 'success',
  NEEDS_CLARIFICATION: 'warning',
  NOT_APPLICABLE: 'neutral',
};

/** Пометка готовности к расчёту: одна и та же в команде и загрузке. */
export function ReadinessBadge({ readiness }: { readiness: string }) {
  const { label } = useReferences();
  return (
    <StatusBadge tone={TONE[readiness] ?? 'neutral'}>
      {label('payrollReadiness', readiness)}
    </StatusBadge>
  );
}

/**
 * Готовность участия к расчёту за период и то, что её держит. Причины сервер отдаёт только
 * с правом на оплату; каждая ведёт туда, где её исправляют, если это место доступно.
 */
export function PayrollCell({
  row,
  directionId,
  access,
  onFix,
}: {
  row: TeamRow;
  directionId: string;
  access: GapAccess;
  onFix: (dialog: 'rate' | 'percent') => void;
}) {
  const { label } = useReferences();
  if (!row.payroll) return <span className="muted-line">—</span>;
  const { readiness, gaps = [] } = row.payroll;
  return (
    <>
      <ReadinessBadge readiness={readiness} />
      {gaps.map((gap) => {
        const text = label('accrualBlocker', gap);
        const fix = gapFix(gap, row, directionId, access);
        return (
          <div key={gap} className={fix ? undefined : 'muted-line'}>
            {!fix ? (
              text
            ) : 'to' in fix ? (
              <Link to={fix.to} className="link-button">
                {text}
              </Link>
            ) : (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  onFix(fix.dialog);
                }}
              >
                {text}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
