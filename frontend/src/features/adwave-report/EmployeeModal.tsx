import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import { compare } from '../../shared/lib/decimal';
import { formatDate, formatQuantity } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import { Loading } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { COMPONENT, issueLabel, ZERO_REASON } from '../adwave-payroll/labels';
import { money } from '../project-economics/format';
import {
  reportApi,
  type AccrualEmployee,
  type AccrualRow,
  type AccrualsFilter,
} from './api';
import { statementLink } from './links';
import { ReportError } from './ReportShell';

type Carry = AccrualEmployee['incomingLines'][number];
type Project = AccrualEmployee['roles'][number]['projects'][number];

const CARRY: Record<Carry['state'], string> = {
  CONFIRMED: 'подтверждено исходной ведомостью',
  SOURCE_NOT_CLOSED: 'исходный месяц ещё не закрыт',
  SOURCE_MISSING: 'в исходном месяце нет записи о переносе',
  AMOUNT_DIFFERS: 'сумма отличается от исходной ведомости',
  NOT_IN_MONTH: 'перенос записан, но в этом месяце его нет',
};

/** Начисления сотрудника: проекты, роли, компоненты, поправки и остатки. */
export function EmployeeModal({
  row,
  filter,
  version,
  onRefresh,
  onClose,
}: {
  row: AccrualRow;
  filter: AccrualsFilter;
  version: string;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const detail = useQuery({
    ...SENSITIVE,
    queryKey: [...reportApi.key, 'employee', row.employeeId, version],
    queryFn: ({ signal }) =>
      reportApi.employee(row.employeeId, filter, version, signal),
  });
  const data = detail.error ? undefined : detail.data;
  return (
    <Modal title={row.employeeName} onClose={onClose}>
      <ReportError error={detail.error} onRefresh={onRefresh} />
      {detail.isPending && <Loading />}
      {data && (
        <>
          <p>
            {data.projectAmount !== null
              ? 'Начисления по проекту: '
              : 'К выплате: '}
            <strong>
              {data.projectAmount === null && data.payable === null
                ? 'появится вместе с ведомостью'
                : money(data.projectAmount ?? data.payable)}
            </strong>
          </p>
          {data.issueCodes.length > 0 && (
            <p className="hint is-warning">
              Требует уточнения: {data.issueCodes.map(issueLabel).join('; ')}
            </p>
          )}
          {data.roles.map((role) => (
            <section className="card-section" key={role.projectRoleId}>
              <h3>{role.roleName}</h3>
              {role.projects.map((project) => (
                <ProjectBlock
                  key={`${project.periodId}-${project.fullAmount}`}
                  project={project}
                />
              ))}
            </section>
          ))}
          <Extras data={data} />
          <Carries
            title="Входящий остаток"
            lines={data.incomingLines}
            text={(l) => `из ведомости за ${formatMonth(l.sourceMonth)}`}
            month={(l) => l.sourceMonth}
          />
          <Carries
            title="Будущий остаток"
            lines={data.futureLines}
            text={(l) => `перейдёт на ${formatMonth(l.targetMonth)}`}
            month={(l) => l.targetMonth}
          />
        </>
      )}
    </Modal>
  );
}

function ProjectBlock({ project: p }: { project: Project }) {
  const known = p.components.filter(
    (c) => c.amount !== null && compare(c.amount, '0') !== 0,
  );
  const zero = p.components.filter((c) => c.zeroReason);
  return (
    <div>
      <strong>{p.projectName}</strong>
      <div className="muted-line">
        Период {formatDate(p.periodStartsOn)} — {formatDate(p.periodEndsOn)}
        {p.rateGrade && ` · ставка ${p.rateGrade}`}
        {` · доля ${formatQuantity(p.sharePercent)} %`}
      </div>
      <p>
        {known
          .map((c) => `${COMPONENT[c.code] ?? c.code} ${money(c.amount)}`)
          .join(' + ') || 'Компонентов нет'}{' '}
        = <strong>{money(p.fullAmount)}</strong> за полный период
      </p>
      <ul className="plain-list">
        {p.parts.map((part) => (
          <li key={`${part.month}-${part.from}`}>
            <span>
              {formatMonth(part.month)}: {part.days} из {part.periodDays}{' '}
              рабочих дней
              {part.current && ' — этот месяц'}
            </span>
            <strong>{money(part.amount)}</strong>
          </li>
        ))}
      </ul>
      {p.issueCodes.length > 0 && (
        <p className="hint is-warning">
          {p.issueCodes.map(issueLabel).join('; ')}
        </p>
      )}
      {zero.length > 0 && (
        <details className="disclosure">
          <summary>Почему некоторые части — ноль</summary>
          <ul className="plain-list">
            {zero.map((c) => (
              <li key={c.code}>
                <span>{COMPONENT[c.code] ?? c.code}</span>
                <span className="muted-line">
                  {ZERO_REASON[c.zeroReason ?? ''] ?? c.zeroReason}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Extras({ data }: { data: AccrualEmployee }) {
  const salary = data.salary !== null && compare(data.salary, '0') !== 0;
  if (!salary && !data.openingBalance && data.adjustmentRows.length === 0)
    return null;
  return (
    <section className="card-section">
      <h3>Оклад, поправки и штрафы</h3>
      <ul className="plain-list">
        {salary && (
          <li>
            <span>Оклад за месяц</span>
            <strong>{money(data.salary)}</strong>
          </li>
        )}
        {data.openingBalance && (
          <li>
            <span>Остаток прежнего реестра</span>
            <strong>{money(data.openingBalance)}</strong>
          </li>
        )}
        {data.adjustmentRows.map((a) => (
          <li key={a.id}>
            <span>
              {a.kind === 'PENALTY' ? 'Штраф' : 'Поправка'} — {a.reason}
            </span>
            <strong>
              {a.kind === 'PENALTY' ? `−${money(a.amount)}` : money(a.amount)}
            </strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Carries({
  title,
  lines,
  text,
  month,
}: {
  title: string;
  lines: readonly Carry[];
  text: (line: Carry) => string;
  month: (line: Carry) => string;
}) {
  if (lines.length === 0) return null;
  return (
    <section className="card-section" aria-label={title}>
      <h3>{title}</h3>
      <ul className="plain-list">
        {lines.map((l) => (
          <li key={`${l.periodId}-${l.assignmentId}-${l.targetMonth}`}>
            <div>
              {l.projectName} · {l.roleName}
              <div className="muted-line">
                <Link to={statementLink(month(l))}>{text(l)}</Link> —{' '}
                {CARRY[l.state]}
              </div>
            </div>
            <strong>{money(l.amount)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
