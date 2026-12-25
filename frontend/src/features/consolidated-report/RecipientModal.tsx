import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { Modal } from '../../shared/ui/Modal';
import { Loading } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { issueLabel } from '../adwave-payroll/labels';
import { ReportError } from '../adwave-report/ReportShell';
import { money } from '../project-economics/format';
import { useReferences } from '../references/ReferencesContext';
import {
  consolidatedApi,
  type AccrualsFilter,
  type AccrualsSummary,
  type PayRow,
  type Recipient,
} from './api';
import { CONFLICT_TEXT, SALARY_PLACE, directionAmount } from './format';
import { sourceStatementLink } from './links';

type Line = Recipient['lines'][number];
type Source = AccrualsSummary['directions'][number];

const SECTIONS: readonly (readonly [Line['section'], string])[] = [
  ['CURRENT', 'К выплате'],
  ['INCOMING', 'К выплате: входящий остаток'],
  ['SEPARATE', 'Учтено отдельно, в выплату не входит'],
  ['UNDECIDED', 'Ведомость оклада не выбрана, в выплату не входит'],
  ['FUTURE', 'Будущий остаток, в выплату не входит'],
];
const CARRY: Record<NonNullable<Line['carry']>['state'], string> = {
  CONFIRMED: 'подтверждено исходной ведомостью',
  SOURCE_NOT_CLOSED: 'исходный месяц ещё не закрыт',
  SOURCE_MISSING: 'в исходном месяце нет записи о переносе',
  AMOUNT_DIFFERS: 'сумма отличается от исходной ведомости',
  NOT_IN_MONTH: 'перенос записан, но в этом месяце его нет',
};
/** Виды начислений AdWave, которых нет в справочнике реестра. */
const KIND: Partial<Record<string, string>> = {
  PART: 'Ставка за период',
  PENALTY: 'Штраф',
  OPENING_BALANCE: 'Остаток прежнего реестра',
};

/** Получатель за месяц: части каждого направления со ссылками на ведомость (ТЗ 4.1 §3). */
export function RecipientModal({
  row,
  directions,
  month,
  filter,
  version,
  onRefresh,
  onClose,
}: {
  row: PayRow;
  directions: readonly Source[];
  month: string;
  filter: AccrualsFilter;
  version: string;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const { label } = useReferences();
  const detail = useQuery({
    ...SENSITIVE,
    queryKey: [...consolidatedApi.key, 'recipient', row.key, filter, version],
    queryFn: ({ signal }) =>
      consolidatedApi.recipient(row, filter, version, signal),
  });
  const data = detail.error ? undefined : detail.data;
  const byProject = filter.projectId !== undefined;
  const issueText = (kind: Source['kind'], code: string) =>
    code === 'STATEMENT_TOTAL_MISMATCH'
      ? 'сумма частей не совпала с ведомостью'
      : kind === 'ADWAVE'
        ? issueLabel(code)
        : label('accrualBlocker', code);
  return (
    <Modal title={row.employeeName} onClose={onClose}>
      <ReportError error={detail.error} onRefresh={onRefresh} />
      {detail.isPending && <Loading />}
      {data && (
        <>
          <p>
            {byProject ? 'Начисления по проекту: ' : 'К выплате: '}
            <strong>
              {money(byProject ? data.projectAmount : data.payable)}
            </strong>
          </p>
          {data.conflicts.map((c) => (
            <p className="hint is-warning" key={c}>
              {CONFLICT_TEXT[c]}{' '}
              {c !== 'STATEMENT_MISSING' && (
                <Link to={`/team/employees/${row.employeeId}`}>
                  Карточка сотрудника
                </Link>
              )}
            </p>
          ))}
          {!data.detailed && (
            <p className="hint">
              Состав начислений виден с правом «Основания начислений».
            </p>
          )}
          {data.directions.map((own) => {
            const source = directions.find((d) => d.id === own.directionId);
            if (!source) return null;
            const issues = data.issues.filter(
              (i) => i.directionId === own.directionId,
            );
            const place = SALARY_PLACE[own.salaryPlace];
            return (
              <section
                className="card-section"
                key={own.directionId}
                aria-label={source.name}
              >
                <h3>{source.name}</h3>
                <p className="muted-line">
                  {!byProject && <>{directionAmount(own, false)} · </>}
                  {place && `${place} · `}
                  {source.statement ? (
                    <Link to={sourceStatementLink(source, month)}>
                      ведомость, версия {source.statement.revision}
                    </Link>
                  ) : (
                    'ведомости ещё нет'
                  )}
                </p>
                {issues.length > 0 && (
                  <p className="hint is-warning">
                    Требует уточнения:{' '}
                    {issues
                      .map((i) => issueText(source.kind, i.code))
                      .join('; ')}
                  </p>
                )}
                {SECTIONS.map(([section, title]) => (
                  <Section
                    key={section}
                    title={title}
                    lines={data.lines.filter(
                      (l) =>
                        l.directionId === own.directionId &&
                        l.section === section,
                    )}
                    month={month}
                    source={source}
                    kind={(kind) => KIND[kind] ?? label('accrualKind', kind)}
                  />
                ))}
              </section>
            );
          })}
        </>
      )}
    </Modal>
  );
}

function Section({
  title,
  lines,
  month,
  source,
  kind,
}: {
  title: string;
  lines: readonly Line[];
  month: string;
  source: Source;
  kind: (kind: string) => string;
}) {
  if (lines.length === 0) return null;
  return (
    <>
      <p className="muted-line">{title}</p>
      <ul className="plain-list">
        {lines.map((l) => (
          <li key={l.key}>
            <div>
              {[kind(l.kind), l.projectName, l.roleName]
                .filter(Boolean)
                .join(' · ')}
              {l.workMonth !== month && (
                <div className="muted-line">{formatMonth(l.workMonth)}</div>
              )}
              {l.carry && (
                <div className="muted-line">
                  {l.carry.sourceMonth !== month && (
                    <>
                      <Link
                        to={sourceStatementLink(source, l.carry.sourceMonth)}
                      >
                        из месяца {formatMonth(l.carry.sourceMonth)}
                      </Link>
                      {' — '}
                    </>
                  )}
                  {CARRY[l.carry.state]}
                </div>
              )}
            </div>
            <strong>{l.amount ? money(l.amount) : 'Не рассчитано'}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}
