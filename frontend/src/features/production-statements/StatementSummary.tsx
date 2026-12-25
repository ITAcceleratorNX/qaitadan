import { formatDateTime, formatMoney } from '../../shared/lib/format';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Detail } from '../accruals/format';
import type { Statement, StatementVersion } from './api';
import { StatementStatus } from './format';

type Action = Statement['allowedActions'][number];
const NEXT: Partial<Record<Statement['status'], [string, Action]>> = {
  DRAFT: ['отправить на проверку', 'SUBMIT'],
  ON_REVIEW: ['утвердить или вернуть с замечанием', 'APPROVE'],
  APPROVED: ['закрыть месяц, чтобы передать остатки', 'CLOSE'],
};

/** Следующий шаг. Кнопки нет — сразу понятно, что дело в правах, а не в ведомости. */
const nextStep = ({
  status,
  allowedActions,
  blockers,
  isSelfApprovalForbidden,
}: Statement) => {
  const [text, action] = NEXT[status] ?? [];
  if (!text || !action) return null;
  // Причины перечислены под итогами
  if (blockers.length > 0)
    return `Дальше: ${blockers.every((code) => code === 'OUTDATED') ? 'обновить ведомость' : 'исправить замечания'}, затем ${text}.`;
  const isForOthers =
    !isSelfApprovalForbidden && !allowedActions.includes(action);
  return `Дальше: ${text}${isForOthers ? '. Это сделает сотрудник с таким правом' : ''}.`;
};

/** Шапка и итоги всей ведомости (ТЗ 3.3 §5): фильтры списка их не меняют. */
export function StatementSummary({
  statement,
  version: { revision, run, composedAt, composedByName, totals },
  isActive,
}: {
  statement: Statement;
  version: Pick<
    StatementVersion,
    'revision' | 'run' | 'composedAt' | 'composedByName' | 'totals'
  >;
  isActive: boolean;
}) {
  const { employees, partners } = totals;
  return (
    <section className="payroll-summary" aria-label="Вся ведомость">
      <div className="payroll-summary-head">
        {isActive ? (
          <StatementStatus status={statement.status} />
        ) : (
          <StatusBadge>Прежняя версия</StatusBadge>
        )}
        {isActive && !statement.isCurrent && (
          <StatusBadge tone="warning">Нужно обновить</StatusBadge>
        )}
        <span className="muted-line">
          Версия {revision} · расчёт версии {run.versionNo} · собрана{' '}
          {formatDateTime(composedAt)}, {composedByName}
        </span>
      </div>
      <dl className="detail-grid">
        <Detail label="Сотрудников">{employees.recipientCount}</Detail>
        <Detail label="Начислено за месяц">
          {formatMoney(employees.accrued)}
        </Detail>
        <Detail label="Входящий остаток">
          {formatMoney(employees.incoming)}
        </Detail>
        <Detail label="К выплате сотрудникам">
          <strong>{formatMoney(employees.payable)}</strong>
        </Detail>
        <Detail label="Будущий остаток">{formatMoney(employees.future)}</Detail>
        <Detail label="Замечаний">{totals.issueCount}</Detail>
        {partners.recipientCount > 0 && (
          <Detail
            label={`Партнёры отдельно: ${String(partners.recipientCount)}`}
          >
            {formatMoney(partners.payable)}
          </Detail>
        )}
      </dl>
      <Aside
        awaiting={totals.awaitingCount}
        separate={totals.separateCount}
        next={isActive ? <Decision statement={statement} /> : null}
      />
    </section>
  );
}

/** Что не вошло в сумму и почему это не ошибка. */
function Aside({
  awaiting,
  separate,
  next,
}: {
  awaiting: number;
  separate: number;
  next: React.ReactNode;
}) {
  const outside = [
    awaiting > 0 && `ждут события — ${String(awaiting)}`,
    separate > 0 && `учтены в другой ведомости — ${String(separate)}`,
  ].filter(Boolean);
  return (
    <p className="hint">
      {next}
      {outside.length > 0 &&
        ` В сумму не входят строки: ${outside.join(', ')}.`}
    </p>
  );
}

function Decision({ statement: s }: { statement: Statement }) {
  const signed = (action: string, at: string | null, by: string | null) =>
    at && `${action} ${formatDateTime(at)}${by ? `, ${by}` : ''}.`;
  return (
    <>
      {[
        s.status === 'CLOSED'
          ? signed('Месяц закрыт', s.closedAt, s.closedByName)
          : signed('Утверждена', s.approvedAt, s.approvedByName),
        s.status === 'CLOSED' && 'Исправления — поправкой в открытом месяце.',
        nextStep(s),
      ]
        .filter(Boolean)
        .join(' ')}
    </>
  );
}
