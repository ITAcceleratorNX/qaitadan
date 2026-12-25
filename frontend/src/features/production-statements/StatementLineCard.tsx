import { Link } from 'react-router-dom';
import { formatMonth } from '../accruals/format';
import { paymentTermsLink } from '../compensation/useTermFilter';
import type { FixAccess, LineDialog } from '../production-payroll/lineFix';
import { LineDetails } from '../production-payroll/LineDetails';
import { statementLink } from '../production-payroll/links';
import { useReferences } from '../references/ReferencesContext';
import type { StatementLine } from './api';
import { homeStatementLink } from './homeStatementLink';

/** Раскрыта сразу, если в строке есть на что смотреть. */
const needsAttention = ({ state, section }: StatementLine) =>
  section === 'UNDECIDED' ||
  state === 'NEEDS_CLARIFICATION' ||
  state === 'AWAITING_EVENT';

/** Строка ведомости: основание расчёта, проект и то, почему она стоит в этом разделе. */
export function StatementLineCard({
  line,
  month,
  isOpen,
  access,
  onDialog,
}: {
  line: StatementLine;
  month: string;
  isOpen: boolean;
  access: FixAccess;
  onDialog: (dialog: LineDialog) => void;
}) {
  return (
    <LineDetails
      line={line}
      place={[line.project?.name, line.assignment?.roleName]
        .filter(Boolean)
        .join(' · ')}
      isOpen={isOpen || needsAttention(line)}
      access={access}
      notes={
        <Placement line={line} month={month} directionId={access.directionId} />
      }
      result={line.section === 'FUTURE' ? 'Будет начислено' : undefined}
      onDialog={onDialog}
    />
  );
}

/** Почему строка в этом разделе и где её вторая половина. */
function Placement({
  line,
  month,
  directionId,
}: {
  line: StatementLine;
  month: string;
  directionId: string;
}) {
  const { ownDirections } = useReferences();
  const { section, workMonth, carryover, salaryDirection, links } = line;
  switch (section) {
    case 'CURRENT':
      return workMonth === month ? null : (
        <p>
          Поправка за {formatMonth(workMonth)}, выплачивается в этом месяце.
        </p>
      );
    case 'INCOMING':
      return carryover ? (
        <p>
          Остаток передала{' '}
          <Link to={statementLink(directionId, carryover.sourceMonth)}>
            ведомость за {formatMonth(carryover.sourceMonth)}
          </Link>
          .
          {!carryover.isAmountFixed &&
            ' Сумма зависит от процента и посчитана по данным этого месяца.'}
        </p>
      ) : (
        <p className="hint">
          Прошлый месяц ещё не закрыт. После закрытия здесь появится ссылка на
          перенос.
        </p>
      );
    case 'FUTURE':
      return (
        <p>
          Войдёт в{' '}
          <Link to={statementLink(directionId, workMonth)}>
            ведомость за {formatMonth(workMonth)}
          </Link>
          , в сумму к выплате сейчас не входит.
        </p>
      );
    case 'SEPARATE': {
      const home = ownDirections.find(({ id }) => id === salaryDirection?.id);
      return (
        <p>
          Учтён отдельно, в эту сумму не входит:{' '}
          {home ? (
            <Link to={homeStatementLink(home, month)}>
              ведомость {home.name}
            </Link>
          ) : (
            `ведомость ${salaryDirection?.name ?? 'другого направления'}`
          )}
          .
        </p>
      );
    }
    case 'UNDECIDED':
      return (
        <p className="hint is-warning">
          Сотрудник работает в нескольких направлениях, и не выбрано, чья
          ведомость платит оклад.{' '}
          {links.termsEmployeeId ? (
            <Link to={paymentTermsLink(links.termsEmployeeId, directionId)}>
              Выбрать в карточке сотрудника
            </Link>
          ) : (
            'Направление выбирают в карточке сотрудника.'
          )}
        </p>
      );
  }
}
