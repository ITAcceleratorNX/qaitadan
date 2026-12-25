import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime, signedMoney } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { Disclosure } from '../../shared/ui/Disclosure';
import { isZero } from '../production-payroll/Amount';
import { payrollLink } from '../production-payroll/links';
import type { Statement } from './api';
import { StatementChanges } from './StatementChanges';
import { useStatementEvents } from './useStatement';
import { ISSUES, type StatementParams } from './useStatementParams';

/** Что мешает согласованию и почему ведомость снова черновик (ТЗ 3.3 §5). */
export function StatementAttention({
  statement,
  params,
  canExplain,
}: {
  statement: Statement;
  params: StatementParams;
  canExplain: boolean;
}) {
  const { blockers, isSelfApprovalForbidden, status } = statement;
  return (
    <>
      <ReturnNotice statement={statement} />
      {blockers.length > 0 && (
        <section className="hint is-warning" aria-label="Мешает согласованию">
          <strong>
            {status === 'ON_REVIEW'
              ? 'Утвердить пока нельзя'
              : 'Отправить на проверку пока нельзя'}
          </strong>
          <ul className="plain-list">
            {blockers.map((blocker) => (
              <Blocker
                key={blocker}
                blocker={blocker}
                statement={statement}
                onShow={() => {
                  params.set({ project: '', person: '', show: ISSUES });
                }}
              />
            ))}
          </ul>
        </section>
      )}
      {statement.update && canExplain && (
        <Disclosure title="Что изменится после обновления">
          <StatementChanges
            version={statement}
            against="RUN"
            runId={statement.update.runId}
          />
        </Disclosure>
      )}
      {status === 'ON_REVIEW' && isSelfApprovalForbidden && (
        <p className="hint">
          В ведомости есть ваша строка. По правилам направления её утверждает
          другой сотрудник.
        </p>
      )}
    </>
  );
}

const MISMATCH: Record<Statement['mismatches'][number]['reason'], string> = {
  MISSING: 'начисления нет',
  DUPLICATE: 'начисление уже в другой строке',
  AMOUNT: 'сумма другая',
};

function Blocker({
  blocker,
  statement: { totals, update, mismatches, directionId, month },
  onShow,
}: {
  blocker: Statement['blockers'][number];
  statement: Statement;
  onShow: () => void;
}) {
  const show = (
    <Button size="sm" variant="secondary" onClick={onShow}>
      Показать
    </Button>
  );
  const row = (text: ReactNode, action?: ReactNode) => (
    <li>
      <span>{text}</span>
      {action}
    </li>
  );
  switch (blocker) {
    case 'OUTDATED':
      return row(
        update
          ? `Данные изменились, строк: ${String(update.changedCount)}${
              isZero(update.difference)
                ? ''
                : `, к выплате ${signedMoney(update.difference)}`
            }. Обновите ведомость и проверьте разницу.`
          : 'Данные расчёта изменились. Обновите ведомость.',
      );
    case 'HAS_GAPS':
      return row(
        `Требуют уточнения, строк: ${String(totals.issueCount - totals.undecidedCount)}`,
        show,
      );
    case 'SALARY_DIRECTION_NOT_SET':
      return row(
        `Не определено, где учесть оклад, строк: ${String(totals.undecidedCount)}. Направление выбирают в карточке сотрудника.`,
        show,
      );
    case 'TOTALS_MISMATCH':
      return row(
        <>
          Суммы не совпадают с начислениями месяца. Пересчитайте его.
          {mismatches.map(({ key, reason }) => (
            <small key={key} className="muted-line">
              {MISMATCH[reason]}: {key}
            </small>
          ))}
        </>,
        <Link to={payrollLink(directionId, month)}>Открыть «Начисления»</Link>,
      );
  }
}

/** Последнее решение, после которого ведомость снова готовят. */
function ReturnNotice({ statement }: { statement: Statement }) {
  const { items } = useStatementEvents(statement);
  const last = items.find(({ action }) =>
    ['RETURNED', 'OUTDATED', 'SUBMITTED'].includes(action),
  );
  if (statement.status !== 'DRAFT' || !last || last.action === 'SUBMITTED')
    return null;
  // Новую версию собрали уже с изменившимися данными: сообщение своё отслужило
  if (last.action === 'OUTDATED' && last.revision !== statement.revision)
    return null;
  return (
    <p className="hint is-warning">
      <strong>
        {last.action === 'RETURNED'
          ? 'Вернули на доработку'
          : 'Проверка прервана'}
      </strong>
      {last.reason && `: ${last.reason}`}{' '}
      <span className="muted-line">
        {[
          formatDateTime(last.createdAt),
          last.action === 'RETURNED' && last.actorName,
        ]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </p>
  );
}
