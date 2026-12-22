import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { compare, movePoint, sum } from '../../../shared/lib/decimal';
import { addDays } from '../../../shared/lib/days';
import { formatDate, today } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../../shared/ui/Feedback';
import { MemberAvatar } from '../../../shared/ui/MemberBadge';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../../shared/ui/Toast';
import { useReferences } from '../../references/ReferencesContext';
import type { Project } from '../api';
import { Section } from '../card/Section';
import { isClosed } from '../statuses';
import { isOpen, teamApi, teamKey, type TeamRow } from '../teamApi';
import { AssignModal } from './AssignModal';
import { ConfirmTeamModal } from './ConfirmTeamModal';
import { EndModal } from './EndModal';
import { PaymentTermModal } from './PaymentTermModal';
import { ReplaceModal } from './ReplaceModal';
import { TransferModal } from './TransferModal';
import { QualitySection } from './QualitySection';
import {
  adwaveRates,
  rateReason,
  rateSource,
  rateStatus,
  ratesKey,
  type Rate,
} from '../../finance/adwave/rates';
import { grades } from '../../finance/adwave/model';

/** Ставка на сегодня или ближайший период назначения. */
function currentRate(rates: Rate[]) {
  const day = today();
  return (
    rates.find((r) => r.periodStartsOn <= day && r.periodEndsOn >= day) ??
    rates.find((r) => r.status === 'NEEDS_CLARIFICATION') ??
    rates.at(-1)
  );
}

/** Свободная доля роли на сегодня: 100 минус доли действующих участников. */
function freeShare(members: TeamRow[], roleId: string) {
  const used = members
    .filter((r) => r.projectRoleId === roleId)
    .map((r) => `-${r.sharePercent}`);
  return movePoint(sum(['100', ...used]), 0);
}

type Dialog =
  | { kind: 'assign' | 'confirm' }
  | { kind: 'replace' | 'end' | 'rate' | 'transfer'; row: TeamRow };

/** `validTo` — первый день без участника, показываем последний день участия. */
const period = (row: TeamRow) =>
  row.validTo
    ? `${formatDate(row.validFrom)} — ${formatDate(addDays(row.validTo, -1))}`
    : `с ${formatDate(row.validFrom)}`;

/** Участник: имя, а роль и период — второй строкой вместо отдельных колонок. */
function Member({ row }: { row: TeamRow }) {
  return (
    <div className="member-badge">
      <MemberAvatar fullName={row.employeeName} />
      <span className="member-meta">
        <strong>{row.employeeName}</strong>
        <small className="row-meta">
          <span>{row.roleName}</span>
          <span>{period(row)}</span>
        </small>
      </span>
    </div>
  );
}

/**
 * Команда проекта (ТЗ проектов §4): участники, кандидаты подбора и прошлые назначения.
 * Ставка — только если она есть в ответе (compensation.read); «Не согласована» — так и
 * пишется, а не нулём.
 */
export function TeamTab({ project }: { project: Project }) {
  const { can } = useAuth();
  const { label } = useReferences();
  const [dialog, setDialog] = useState<Dialog>();
  const team = useQuery({
    queryKey: teamKey(project.id),
    queryFn: ({ signal }) => teamApi.all(project.id, signal),
  });
  const open = !isClosed(project);
  const manage = open && can('project.team.write');
  // Тимлид Adwave работает только после передачи проекта и только со своими таргетологами
  const lead =
    open &&
    !manage &&
    can('project.target.assign') &&
    project.rules?.teamAssignmentMode === 'TEAM_LEADS' &&
    Boolean(project.handedOverAt);
  const canRate = open && can('compensation.write');
  // AdWave: доли участия, передача и ставка назначения (ТЗ 2.1 §5–6)
  const adwave = project.rules?.adwavePay === true;
  const seeRates = adwave && can('compensation.read');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const cache = useQueryClient();
  const rates = useQuery({
    queryKey: ratesKey(project.id),
    queryFn: ({ signal }) => adwaveRates.forProject(project.id, signal),
    enabled: seeRates,
    ...SENSITIVE,
  });
  const toast = useToast();
  const recheck = useMutation({
    mutationFn: (id: string) => adwaveRates.check(id),
    // Результат виден сразу: ставка закреплена или почему всё ещё нет
    onSuccess: (views) => {
      const open = views.find((v) => v.status === 'NEEDS_CLARIFICATION');
      if (!open) toast.success('Условия закреплены');
      else
        toast.error(
          `Всё ещё требует уточнения: ${open.reason ? rateReason[open.reason].toLowerCase() : 'условия не найдены'} (${formatDate(open.date)}). ` +
            'Условия сотрудника должны действовать с даты начала участия.',
        );
    },
    onSettled: () =>
      cache.invalidateQueries({ queryKey: ratesKey(project.id) }),
  });
  const rateOf = (id: string) =>
    currentRate((rates.data ?? []).filter((r) => r.assignmentId === id));

  if (team.isPending) return <Loading />;
  if (team.error) return <ErrorBanner error={team.error} />;
  const rows = team.data;
  const allMembers = rows.filter((r) => isOpen(r) && r.stage === 'CONFIRMED');
  const members = onlyIssues
    ? allMembers.filter((r) => rateOf(r.id)?.status === 'NEEDS_CLARIFICATION')
    : allMembers;
  const issues = allMembers.filter(
    (r) => rateOf(r.id)?.status === 'NEEDS_CLARIFICATION',
  ).length;
  const candidates = rows.filter((r) => isOpen(r) && r.stage === 'PRELIMINARY');
  const confirmable = manage && !project.teamConfirmedAt;
  const past = rows.filter((r) => !isOpen(r));
  const showRate = rows.some((r) => r.rateStatus !== undefined);

  function actionsFor(row: TeamRow): RowAction[] {
    const target = lead && row.roleCode === 'TARGETOLOGIST';
    const change = manage || target;
    const set = (kind: 'replace' | 'end' | 'rate' | 'transfer') => () => {
      setDialog({ kind, row });
    };
    const rate = seeRates ? rateOf(row.id) : undefined;
    return [
      change && { label: 'Заменить', onClick: set('replace') },
      change && adwave && { label: 'Передать', onClick: set('transfer') },
      canRate && !adwave && { label: 'Ставка', onClick: set('rate') },
      canRate &&
        rate?.status === 'NEEDS_CLARIFICATION' && {
          label: 'Проверить повторно',
          onClick: () => {
            recheck.mutate(row.id);
          },
        },
      change && { label: 'Снять', onClick: set('end'), danger: true },
    ].filter((action) => action !== false);
  }

  const employeeColumn: Column<TeamRow> = {
    key: 'employee',
    header: 'Участник',
    render: (row) => <Member row={row} />,
  };
  const memberColumns: Column<TeamRow>[] = [
    employeeColumn,
    ...(adwave
      ? [
          {
            key: 'share',
            header: 'Доля',
            render: (row: TeamRow) => `${movePoint(row.sharePercent, 0)} %`,
          },
        ]
      : []),
    ...(seeRates
      ? [
          {
            key: 'adwave-rate',
            header: 'Финансы',
            render: (row: TeamRow) => <RateCell rate={rateOf(row.id)} />,
          },
        ]
      : []),
    ...(showRate && !adwave
      ? [
          {
            key: 'rate',
            header: 'Ставка',
            render: (row: TeamRow) =>
              row.rateStatus === 'AGREED' ? (
                <StatusBadge tone="success">
                  {row.paymentTerm?.individual
                    ? 'Индивидуальная'
                    : 'Согласована'}
                </StatusBadge>
              ) : (
                <StatusBadge tone="warning">Не согласована</StatusBadge>
              ),
          },
        ]
      : []),
  ];
  const pastColumns: Column<TeamRow>[] = [
    employeeColumn,
    {
      key: 'end',
      header: 'Окончание',
      render: (row) => (
        <>
          {row.endReason && label('assignmentEndReason', row.endReason)}
          {row.endComment && <div className="muted-line">{row.endComment}</div>}
        </>
      ),
    },
  ];
  const close = () => {
    setDialog(undefined);
  };

  return (
    <>
      <Section
        id="project-members"
        title="Участники"
        action={
          <div className="button-row">
            {confirmable && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDialog({ kind: 'confirm' });
                }}
              >
                Утвердить состав
              </Button>
            )}
            {(manage || lead) && (
              <Button
                size="sm"
                icon="plus"
                onClick={() => {
                  setDialog({ kind: 'assign' });
                }}
              >
                Назначить
              </Button>
            )}
          </div>
        }
      >
        {project.teamConfirmedAt && (
          <p className="hint">
            Состав утверждён {formatDate(project.teamConfirmedAt.slice(0, 10))}.
          </p>
        )}
        {adwave && (
          <AdwaveSummary
            members={allMembers}
            issues={issues}
            onlyIssues={onlyIssues}
            setOnlyIssues={seeRates ? setOnlyIssues : undefined}
          />
        )}
        <ErrorBanner error={rates.error ?? recheck.error} />
        <DataTable
          label="Участники проекта"
          columns={memberColumns}
          rows={members}
          rowKey={({ id }) => id}
          actions={(row) => <RowActions actions={actionsFor(row)} />}
          empty={<EmptyState title="Участников пока нет" />}
        />
      </Section>

      <QualitySection project={project} />

      {candidates.length > 0 && (
        <Section id="project-candidates" title="Кандидаты подбора">
          <DataTable
            label="Список кандидатов"
            columns={memberColumns}
            rows={candidates}
            rowKey={({ id }) => id}
            empty={<EmptyState title="Кандидатов из подбора нет" />}
          />
        </Section>
      )}

      {past.length > 0 && (
        <Section id="project-past" title="Прошлые назначения">
          {/* Нужны редко: свёрнуты, пока их не откроют */}
          <details className="disclosure">
            <summary>Показать ({past.length})</summary>
            <DataTable
              label="Список прошлых назначений"
              columns={pastColumns}
              rows={past}
              rowKey={({ id }) => id}
              empty={null}
            />
          </details>
        </Section>
      )}

      {dialog?.kind === 'assign' && (
        <AssignModal project={project} target={lead} onClose={close} />
      )}
      {dialog?.kind === 'confirm' && (
        <ConfirmTeamModal
          project={project}
          candidates={candidates}
          onClose={close}
        />
      )}
      {dialog?.kind === 'replace' && (
        <ReplaceModal row={dialog.row} target={lead} onClose={close} />
      )}
      {dialog?.kind === 'transfer' && (
        <TransferModal row={dialog.row} target={lead} onClose={close} />
      )}
      {dialog?.kind === 'end' && (
        <EndModal row={dialog.row} target={lead} onClose={close} />
      )}
      {dialog?.kind === 'rate' && (
        <PaymentTermModal row={dialog.row} onClose={close} />
      )}
    </>
  );
}

/**
 * Только то, что требует внимания: роли со свободной долей и участники, у которых
 * нужно уточнить условия. Когда всё распределено и закреплено, блока нет.
 */
function AdwaveSummary({
  members,
  issues,
  onlyIssues,
  setOnlyIssues,
}: {
  members: TeamRow[];
  issues: number;
  onlyIssues: boolean;
  setOnlyIssues?: (value: boolean) => void;
}) {
  const roles = [...new Map(members.map((r) => [r.projectRoleId, r])).values()]
    .map((r) => ({ ...r, free: freeShare(members, r.projectRoleId) }))
    .filter(({ free }) => compare(free, '0') > 0);
  const flagged = setOnlyIssues && (issues > 0 || onlyIssues);
  return (
    <>
      {flagged && (
        <div className="hint is-warning notice-line">
          <span>Нужно уточнить условия оплаты: {issues} чел.</span>
          <label className="check-line">
            <input
              type="checkbox"
              checked={onlyIssues}
              onChange={(e) => {
                setOnlyIssues(e.target.checked);
              }}
            />
            Только «Требует уточнения»
          </label>
        </div>
      )}
      {roles.length > 0 && (
        <p className="muted-line">
          {roles.map((r) => (
            <span key={r.projectRoleId} className="free-share">
              {r.roleName}: свободно {r.free} %
            </span>
          ))}
        </p>
      )}
    </>
  );
}

/** Статус ставки назначения: закреплена (источник, грейд ставки) или что уточнить. */
function RateCell({ rate }: { rate?: Rate }) {
  if (!rate) return <span className="muted-line">—</span>;
  if (rate.status === 'FIXED') {
    // Источник и грейд ставки — по наведению: в строке достаточно, что условия есть
    const details = [
      rate.source && rateSource[rate.source],
      rate.rateGrade && `ставка ${grades[rate.rateGrade]}`,
      rate.source === 'TRANSFER' &&
        rate.employeeGrade &&
        rate.employeeGrade !== rate.rateGrade &&
        `грейд исполнителя ${grades[rate.employeeGrade]}`,
    ].filter(Boolean);
    return (
      <span title={details.join(' · ') || undefined}>
        <StatusBadge tone="success">{rateStatus.FIXED}</StatusBadge>
        {rate.missing.length > 0 && (
          <div className="muted-line">
            Требуют уточнения: {rate.missing.length}
          </div>
        )}
      </span>
    );
  }
  return (
    <>
      <StatusBadge tone="warning">{rateStatus.NEEDS_CLARIFICATION}</StatusBadge>
      {rate.reason && (
        <div className="muted-line">{rateReason[rate.reason]}</div>
      )}
    </>
  );
}
