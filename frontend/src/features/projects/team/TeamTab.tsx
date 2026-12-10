import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatDate } from '../../../shared/lib/format';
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

type Dialog =
  | { kind: 'assign' | 'confirm' }
  | { kind: 'replace' | 'end' | 'rate'; row: TeamRow };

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

  if (team.isPending) return <Loading />;
  if (team.error) return <ErrorBanner error={team.error} />;
  const rows = team.data;
  const members = rows.filter((r) => isOpen(r) && r.stage === 'CONFIRMED');
  const candidates = rows.filter((r) => isOpen(r) && r.stage === 'PRELIMINARY');
  const past = rows.filter((r) => !isOpen(r));
  const showRate = rows.some((r) => r.rateStatus !== undefined);

  function actionsFor(row: TeamRow): RowAction[] {
    const target = lead && row.roleCode === 'TARGETOLOGIST';
    const change = manage || target;
    const set = (kind: 'replace' | 'end' | 'rate') => () => {
      setDialog({ kind, row });
    };
    return [
      change && { label: 'Заменить', onClick: set('replace') },
      canRate && { label: 'Ставка', onClick: set('rate') },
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
    ...(showRate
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
      {dialog?.kind === 'end' && (
        <EndModal row={dialog.row} target={lead} onClose={close} />
      )}
      {dialog?.kind === 'rate' && (
        <PaymentTermModal row={dialog.row} onClose={close} />
      )}
    </>
  );
}
