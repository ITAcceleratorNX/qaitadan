import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { movePoint } from '../../../shared/lib/decimal';
import { formatDate } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../../shared/ui/DataTable';
import { EmptyState } from '../../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useAuth } from '../../auth/AuthContext';
import { useReferences } from '../../references/ReferencesContext';
import type { Project } from '../api';
import { Section } from '../card/Section';
import { PeriodSelect, useProjectPeriod } from '../period';
import { isClosed } from '../statuses';
import { isOpen, teamApi, teamKey, type TeamRow } from '../teamApi';
import { projectVolumesQuery } from '../volumes';
import { FreeShares, RateCell } from './adwaveTeam';
import { IssuesFilter } from './IssuesFilter';
import { Member } from './Member';
import { PayrollCell } from './PayrollCell';
import { QualitySection } from './QualitySection';
import { RateStatusCell } from './RateStatusCell';
import { TeamDialogs, type TeamDialog } from './TeamDialogs';
import { useAdwaveRates } from './useAdwaveRates';
import { VolumeCell } from './VolumeCell';

type RowDialog = Extract<TeamDialog, { row: TeamRow }>['kind'];

/**
 * Команда проекта (ТЗ проектов §4): участники, кандидаты подбора и прошлые назначения.
 * Ставка — только если она есть в ответе (compensation.read); «Не согласована» — так и
 * пишется, а не нулём. В Production видны объём, доля и готовность к расчёту за период:
 * кто ушёл, но работал в нём, остаётся в списке — его работу тоже оплачивают.
 */
export function TeamTab({ project }: { project: Project }) {
  const { can } = useAuth();
  const { label } = useReferences();
  const [dialog, setDialog] = useState<TeamDialog>();
  const periodId = useProjectPeriod();
  const team = useQuery({
    queryKey: [...teamKey(project.id), periodId ?? 'latest'],
    queryFn: ({ signal }) => teamApi.all(project.id, signal, periodId),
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
  // Процент за прошедший период вводят и после завершения проекта
  const canPercent = can('compensation.write');
  // AdWave: доли участия, передача и ставка назначения (ТЗ 2.1 §5–6)
  const adwave = project.rules?.adwavePay === true;
  const seeRates = adwave && can('compensation.read');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const rates = useAdwaveRates(project.id, seeRates);
  const seeVolumes = !adwave && can('project.scope.read');
  const volumes = useQuery({
    ...projectVolumesQuery(project.id, periodId),
    enabled: seeVolumes,
  });
  const volumesOf = (row: TeamRow) =>
    (volumes.data ?? []).filter(({ assignmentId }) => assignmentId === row.id);

  if (team.isPending) return <Loading />;
  if (team.error) return <ErrorBanner error={team.error} />;
  const rows = team.data;
  // Участие закрыто, но в выбранном периоде оно было: расчёту нужны и его данные
  const worked = (row: TeamRow) => isOpen(row) || row.payroll !== null;
  const allMembers = rows.filter((r) => worked(r) && r.stage === 'CONFIRMED');
  const unclear = (row: TeamRow) =>
    (adwave ? rates.rateOf(row.id)?.status : row.payroll?.readiness) ===
    'NEEDS_CLARIFICATION';
  const issues = allMembers.filter(unclear);
  const members = onlyIssues ? issues : allMembers;
  const candidates = rows.filter((r) => isOpen(r) && r.stage === 'PRELIMINARY');
  const confirmable = manage && !project.teamConfirmedAt;
  const past = rows.filter((r) => !worked(r));
  const showRate = !adwave && rows.some((r) => r.rateStatus !== undefined);
  const showPayroll = rows.some((r) => r.payroll !== null);

  function actionsFor(row: TeamRow): RowAction[] {
    const target = lead && row.roleCode === 'TARGETOLOGIST';
    const active = isOpen(row);
    const change = active && (manage || target);
    const set = (kind: RowDialog) => () => {
      setDialog({ kind, row });
    };
    const rate = seeRates ? rates.rateOf(row.id) : undefined;
    return [
      change && { label: 'Заменить', onClick: set('replace') },
      change && adwave && { label: 'Передать', onClick: set('transfer') },
      active && canRate && !adwave && { label: 'Ставка', onClick: set('rate') },
      canPercent &&
        Boolean(row.payroll?.payPercent) && {
          label: 'Процент',
          onClick: set('percent'),
        },
      canRate &&
        rate?.status === 'NEEDS_CLARIFICATION' && {
          label: 'Проверить повторно',
          onClick: () => {
            rates.recheck(row.id);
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
            render: (row: TeamRow) => <RateCell rate={rates.rateOf(row.id)} />,
          },
        ]
      : []),
    ...(seeVolumes
      ? [
          {
            key: 'volume',
            header: 'Объём',
            render: (row: TeamRow) =>
              volumes.isPending ? '…' : <VolumeCell volumes={volumesOf(row)} />,
          },
        ]
      : []),
    ...(showRate
      ? [
          {
            key: 'rate',
            header: 'Ставка',
            render: (row: TeamRow) => <RateStatusCell row={row} />,
          },
        ]
      : []),
    ...(showPayroll
      ? [
          {
            key: 'payroll',
            header: 'К расчёту',
            render: (row: TeamRow) => (
              <PayrollCell
                row={row}
                directionId={project.directionId ?? ''}
                access={{ canRate, canPercent, can }}
                onFix={(kind) => {
                  setDialog({ kind, row });
                }}
              />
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
            {!adwave && <PeriodSelect projectId={project.id} />}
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
        {(seeRates || showPayroll) && (
          <IssuesFilter
            people={new Set(issues.map((r) => r.employeeId)).size}
            checked={onlyIssues}
            onChange={setOnlyIssues}
          />
        )}
        {adwave && <FreeShares members={allMembers} />}
        <ErrorBanner error={rates.error ?? volumes.error} />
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

      {dialog && (
        <TeamDialogs
          dialog={dialog}
          project={project}
          target={lead}
          candidates={candidates}
          rows={rows}
          volumesOf={volumesOf}
          onClose={close}
        />
      )}
    </>
  );
}
