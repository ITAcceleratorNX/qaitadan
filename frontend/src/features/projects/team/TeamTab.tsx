import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { movePoint, sum } from '../../../shared/lib/decimal';
import { formatDate, today } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../../shared/ui/Feedback';
import { MemberBadge } from '../../../shared/ui/MemberBadge';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useAuth } from '../../auth/AuthContext';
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

const period = (row: TeamRow) =>
  `${formatDate(row.validFrom)} — ${row.validTo ? formatDate(row.validTo) : '…'}`;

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
  const recheck = useMutation({
    mutationFn: (id: string) => adwaveRates.check(id),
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
  const candidates = rows.filter((r) => isOpen(r) && r.stage === 'PRELIMINARY');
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

  const memberColumns: Column<TeamRow>[] = [
    {
      key: 'employee',
      header: 'Участник',
      render: (row) => <MemberBadge fullName={row.employeeName} />,
    },
    { key: 'role', header: 'Роль', render: (row) => row.roleName },
    { key: 'period', header: 'Период', render: period },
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
    ...memberColumns.slice(0, 3),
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
          (manage || lead) && (
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                setDialog({ kind: 'assign' });
              }}
            >
              Назначить
            </Button>
          )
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

      {(candidates.length > 0 || (manage && !project.teamConfirmedAt)) && (
        <Section
          id="project-candidates"
          title="Кандидаты подбора"
          action={
            manage &&
            !project.teamConfirmedAt && (
              <Button
                size="sm"
                onClick={() => {
                  setDialog({ kind: 'confirm' });
                }}
              >
                Утвердить состав
              </Button>
            )
          }
        >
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
          <DataTable
            label="Список прошлых назначений"
            columns={pastColumns}
            rows={past}
            rowKey={({ id }) => id}
            empty={null}
          />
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

/** Свободная доля по ролям и фильтр «Требует уточнения». */
function AdwaveSummary({
  members,
  onlyIssues,
  setOnlyIssues,
}: {
  members: TeamRow[];
  onlyIssues: boolean;
  setOnlyIssues?: (value: boolean) => void;
}) {
  const roles = [...new Map(members.map((r) => [r.projectRoleId, r])).values()];
  return (
    <div className="button-row">
      {roles.map((r) => (
        <span key={r.projectRoleId} className="muted-line">
          {r.roleName}: свободно {freeShare(members, r.projectRoleId)} %
        </span>
      ))}
      {setOnlyIssues && (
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
      )}
    </div>
  );
}

/** Статус ставки назначения: закреплена (источник, грейд ставки) или что уточнить. */
function RateCell({ rate }: { rate?: Rate }) {
  if (!rate) return <span className="muted-line">—</span>;
  if (rate.status === 'FIXED')
    return (
      <>
        <StatusBadge tone="success">{rateStatus.FIXED}</StatusBadge>
        <div className="muted-line">
          {rate.source && rateSource[rate.source]}
          {rate.rateGrade && ` · ставка ${grades[rate.rateGrade]}`}
          {rate.source === 'TRANSFER' &&
            rate.employeeGrade &&
            rate.employeeGrade !== rate.rateGrade &&
            ` (грейд исполнителя ${grades[rate.employeeGrade]})`}
        </div>
        {rate.missing.length > 0 && (
          <div className="muted-line">
            Требуют уточнения: {rate.missing.length}
          </div>
        )}
      </>
    );
  return (
    <>
      <StatusBadge tone="warning">{rateStatus.NEEDS_CLARIFICATION}</StatusBadge>
      {rate.reason && (
        <div className="muted-line">{rateReason[rate.reason]}</div>
      )}
    </>
  );
}
