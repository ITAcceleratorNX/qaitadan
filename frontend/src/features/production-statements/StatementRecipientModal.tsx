import { useState } from 'react';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney } from '../../shared/lib/format';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { useAuth } from '../auth/AuthContext';
import { isZero } from '../production-payroll/Amount';
import { CommissionDialog } from '../production-payroll/CommissionDialog';
import type { FixAccess, LineDialog } from '../production-payroll/lineFix';
import { SalaryDialog } from '../production-payroll/SalaryDialog';
import { useReferences } from '../references/ReferencesContext';
import {
  statementsApi,
  versionKey,
  type Section,
  type Statement,
  type StatementLine,
  type StatementRecipient,
  type VersionRef,
} from './api';
import { StatementLineCard } from './StatementLineCard';

/** Порядок чтения: сначала то, что мешает, затем суммы к выплате и то, что в них не входит. */
const ORDER: readonly Section[] = [
  'UNDECIDED',
  'CURRENT',
  'INCOMING',
  'FUTURE',
  'SEPARATE',
];
/** Столько строк видно целиком: раскрывать каждую незачем. */
const SHORT_LIST = 4;

/**
 * Расшифровка получателя (ТЗ 3.3 §5): основание, месяц работы, поправки и ссылка на перенос.
 * Итог здесь не правится — исправляют источник.
 */
export function StatementRecipientModal({
  statement,
  version,
  projectId,
  recipient,
  onClose,
}: {
  statement: Statement;
  version: VersionRef;
  projectId: string | undefined;
  recipient: StatementRecipient;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const [dialog, setDialog] = useState<{
    kind: LineDialog;
    line: StatementLine;
  }>();
  const filter = {
    employeeId: recipient.employeeId,
    ...(projectId && { projectId }),
  };
  const list = usePagedQuery(
    [...versionKey(version), 'lines', filter],
    (page, signal) =>
      statementsApi.lines(version, { ...filter, ...page }, signal),
    { sensitive: true },
  );
  const access: FixAccess = {
    can,
    directionId: statement.directionId,
    canCalculate:
      version.revision === statement.revision &&
      statement.allowedActions.includes('REFRESH'),
  };
  return (
    <Modal title={recipient.employeeName} onClose={onClose}>
      <p>
        {projectId ? 'По отбору к выплате: ' : 'К выплате: '}
        <strong>{formatMoney(recipient.payable)}</strong>
        {!isZero(recipient.future) &&
          `, перейдёт дальше ${formatMoney(recipient.future)}`}
      </p>
      <ProtectedError error={list.error} />
      {list.isPending && <Loading />}
      {ORDER.map((section) => ({
        section,
        lines: list.items.filter((line) => line.section === section),
      }))
        .filter(({ lines }) => lines.length > 0)
        .map(({ section, lines }) => (
          <section key={section} className="card-section">
            <h3>{label('payrollStatementSection', section)}</h3>
            {lines.map((line) => (
              <StatementLineCard
                key={line.key}
                line={line}
                month={statement.month}
                isOpen={list.total <= SHORT_LIST}
                access={access}
                onDialog={(kind) => {
                  setDialog({ kind, line });
                }}
              />
            ))}
          </section>
        ))}
      <LoadMore
        shown={list.items.length}
        total={list.total}
        onClick={list.loadMore}
      />
      {!list.isPending && access.canCalculate && (
        <p className="hint">
          Сумму за {formatMonth(statement.month)} меняют в её источнике. После
          исправления обновите ведомость: отбор сохранится.
        </p>
      )}
      {dialog?.kind === 'salary' && (
        <SalaryDialog
          employeeId={dialog.line.recipient.id}
          month={statement.month}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {dialog?.kind === 'commission' && dialog.line.period && (
        <CommissionDialog
          periodId={dialog.line.period.id}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
    </Modal>
  );
}
