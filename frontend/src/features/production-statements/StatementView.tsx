import { sum } from '../../shared/lib/decimal';
import { formatMoney } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { Disclosure } from '../../shared/ui/Disclosure';
import { useAuth } from '../auth/AuthContext';
import { isZero } from '../production-payroll/Amount';
import type { Statement } from './api';
import { Discrepancies } from './Discrepancies';
import { isLocked } from './format';
import { Remainders } from './Remainders';
import { StatementAttention } from './StatementAttention';
import { StatementChanges } from './StatementChanges';
import { StatementHistory } from './StatementHistory';
import { StatementRegistry } from './StatementRegistry';
import { StatementSummary } from './StatementSummary';
import { useStatementVersions } from './useStatement';
import type { StatementParams } from './useStatementParams';

/**
 * Одна версия ведомости. Строки читаются по её номеру, поэтому итог и список не расходятся, даже
 * если рядом собирают следующую.
 */
export function StatementView({
  statement,
  params,
}: {
  statement: Statement;
  params: StatementParams;
}) {
  const { can } = useAuth();
  const canExplain = can('accrual.basis.read');
  const versions = useStatementVersions(statement);
  const revision = params.revision ?? statement.revision;
  const isActive = revision === statement.revision;
  const shown = isActive
    ? statement
    : versions.data?.items.find((item) => item.revision === revision);
  const version = { id: statement.id, revision };
  const future = sum([
    statement.totals.employees.future,
    statement.totals.partners.future,
  ]);
  return (
    <>
      {!isActive && (
        <div className="hint is-warning notice-line">
          Показана прежняя версия ведомости, сейчас действует другая.
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              params.setRevision('');
            }}
          >
            К действующей
          </Button>
        </div>
      )}
      {shown && (
        <StatementSummary
          statement={statement}
          version={shown}
          isActive={isActive}
        />
      )}
      {isActive && (
        <StatementAttention
          statement={statement}
          params={params}
          canExplain={canExplain}
        />
      )}
      {isActive && canExplain && isLocked(statement) && (
        <Discrepancies statement={statement} />
      )}
      {canExplain && revision > 1 && (
        <Disclosure
          key={revision}
          title={`Что изменилось в версии ${String(revision)}`}
        >
          <StatementChanges version={version} against="PREVIOUS" />
        </Disclosure>
      )}
      <StatementRegistry
        statement={statement}
        version={version}
        params={params}
      />
      {isActive && canExplain && !isZero(future) && (
        <Disclosure title={`Остатки следующих месяцев: ${formatMoney(future)}`}>
          <Remainders statement={statement} />
        </Disclosure>
      )}
      <Disclosure title="История решений">
        <StatementHistory statement={statement} />
      </Disclosure>
    </>
  );
}
