import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { useReferences } from '../references/ReferencesContext';
import type { Statement } from './api';

const TONE: Record<Statement['status'], Tone> = {
  DRAFT: 'neutral',
  ON_REVIEW: 'info',
  APPROVED: 'success',
  CLOSED: 'success',
};

export function StatementStatus({ status }: Pick<Statement, 'status'>) {
  const { label } = useReferences();
  return (
    <StatusBadge tone={TONE[status]}>
      {label('payrollStatementStatus', status)}
    </StatusBadge>
  );
}

/** Утверждённые суммы больше не меняются. */
export const isLocked = ({ status }: Pick<Statement, 'status'>) =>
  status === 'APPROVED' || status === 'CLOSED';
