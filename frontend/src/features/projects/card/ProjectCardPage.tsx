import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRecordId } from '../../../shared/lib/recordId';
import { Button } from '../../../shared/ui/Button';
import { ActionMenu, type MenuAction } from '../../../shared/ui/ActionMenu';
import { useConfirm } from '../../../shared/ui/ConfirmDialog';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { ErrorBanner } from '../../../shared/ui/QueryState';
import {
  RecordHeader,
  RecordState,
  RecordTabs,
  type RecordTab,
} from '../../../shared/ui/RecordPage';
import { useToast } from '../../../shared/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { useReferences } from '../../references/ReferencesContext';
import { projectKey, projectsApi, type Project } from '../api';
import { ComplexityModal } from '../modals/ComplexityModal';
import { EditProjectModal } from '../modals/EditProjectModal';
import { StatusModal } from '../modals/StatusModal';
import { tabParams } from '../period';
import { ProjectDirection } from '../ProjectDirection';
import { STATUS_TONE, isClosed, nextStatuses } from '../statuses';
import { useRefreshProjects } from '../useRefreshProjects';
import { HistoryTab } from './HistoryTab';
import { ScopeTab } from '../scope/ScopeTab';
import { TeamTab } from '../team/TeamTab';
import { ChatSection } from './ChatSection';
import { MainTab } from './MainTab';
import { StrategyTab } from './StrategyTab';
import { PayrollNotice } from '../../project-economics/PayrollNotice';
import { ProjectFinanceTab } from '../../project-economics/ProjectFinanceTab';
import { ProjectTasksTab } from '../../tasks/ProjectTasksTab';

const BACK = { backTo: '/projects/list', backLabel: 'К списку проектов' };

type Dialog = 'edit' | 'status' | 'complexity';

/** Дополнительные вкладки, которые подключают другие части карточки. */
export type ExtraTabs = (project: Project) => RecordTab[];

/**
 * Карточка проекта (ТЗ проектов §3–7): вкладка в адресе `?tab=`. Действия видны по правам,
 * но окончательно их проверяет сервер.
 */
export function ProjectCard({ extraTabs }: { extraTabs?: ExtraTabs }) {
  const id = useRecordId();
  const { can, scopesOf } = useAuth();
  const { label } = useReferences();
  const confirm = useConfirm();
  const toast = useToast();
  const refresh = useRefreshProjects();
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<Dialog>();
  const {
    data: project,
    isPending,
    error,
  } = useQuery({
    queryKey: projectKey(id),
    queryFn: ({ signal }) => projectsApi.get(id, signal),
  });
  const handover = useMutation({
    mutationFn: (p: Project) => projectsApi.handover(p.id, p.version ?? 0),
    onSuccess: async () => {
      await refresh();
      toast.success('Проект передан тимлидам');
    },
    onError: () => refresh(),
  });

  if (!project)
    return <RecordState isPending={isPending} error={error} {...BACK} />;

  // Полной карточки нет — только ссылка или распределение (тимлид видит переданный проект
  // для взятия): действий и вкладок полной карточки нет. Версия и правила есть и при
  // распределении, поэтому признак — поле, которое сервер отдаёт только полной карточке.
  const full = project.responsibleUserId !== undefined;
  const canWrite = full && can('project.write') && !isClosed(project);
  const canHandover =
    full &&
    can('project.handover') &&
    project.rules?.teamAssignmentMode === 'TEAM_LEADS' &&
    !project.handedOverAt &&
    !isClosed(project);
  const close = () => {
    setDialog(undefined);
  };
  const open = (next: Dialog) => () => {
    setDialog(next);
  };

  const tabs: RecordTab[] = [
    {
      id: 'main',
      label: 'Основное',
      content: (
        <>
          <MainTab
            project={project}
            onComplexity={canWrite ? open('complexity') : undefined}
          />
          {full && can('project.read') && (
            <ChatSection projectId={project.id} canWrite={canWrite} />
          )}
        </>
      ),
    },
    // Состав в карточке сервер отдаёт по тому же правилу, что и маршрут команды. Область
    // «своя команда» (TEAM) открывает своих сотрудников в любом проекте, который виден не
    // только ссылкой, в том числе «для взятия»: так тимлид берёт проект.
    ...(project.team !== undefined ||
    (scopesOf('team.read').includes('TEAM') &&
      project.handedOverAt !== undefined)
      ? [
          {
            id: 'team',
            label: 'Команда',
            content: <TeamTab project={project} />,
          },
        ]
      : []),
    ...(can('project.scope.read')
      ? [
          {
            id: 'scope',
            label: 'Объёмы',
            content: <ScopeTab project={project} />,
          },
        ]
      : []),
    ...(can('task.read')
      ? [
          {
            id: 'tasks',
            label: 'Задачи',
            content: <ProjectTasksTab project={project} />,
          },
        ]
      : []),
    ...(project.strategySession && can('event.read')
      ? [
          {
            id: 'strategy',
            label: 'Стратсессия',
            content: <StrategyTab project={project} />,
          },
        ]
      : []),
    ...(can('project.finance.read')
      ? [
          {
            id: 'finance',
            label: 'Финансы',
            content: <ProjectFinanceTab projectId={project.id} />,
          },
        ]
      : []),
    ...(extraTabs?.(project) ?? []),
    ...(full && can('project.read')
      ? [
          {
            id: 'history',
            label: 'История',
            content: <HistoryTab projectId={project.id} />,
          },
        ]
      : []),
  ];
  const active = tabs.some((tab) => tab.id === params.get('tab'))
    ? (params.get('tab') ?? 'main')
    : 'main';

  const actions: ReactNode[] = [];
  // Редкие действия — в меню «⋯»: на шапке остаётся только главное
  const more: MenuAction[] = [];
  if (canWrite) more.push({ label: 'Изменить', onClick: open('edit') });
  if (canWrite && nextStatuses(project).length > 0)
    more.push({ label: 'Сменить статус', onClick: open('status') });
  if (canHandover)
    actions.push(
      <Button
        key="handover"
        loading={handover.isPending}
        onClick={() =>
          void confirm({
            title: 'Передать проект тимлидам?',
            message:
              'Проект возьмёт первый тимлид, который назначит своего таргетолога.',
            confirmLabel: 'Передать',
          }).then((ok) => {
            if (ok) handover.mutate(project);
          })
        }
      >
        Передать тимлидам
      </Button>,
    );

  return (
    <>
      <RecordHeader
        {...BACK}
        title={project.name}
        badges={
          <>
            <ProjectDirection directionId={project.directionId} />
            {project.status && (
              <StatusBadge tone={STATUS_TONE[project.status]}>
                {label('projectStatus', project.status)}
              </StatusBadge>
            )}
          </>
        }
        actions={
          (actions.length > 0 || more.length > 0) && (
            <>
              {actions}
              {more.length > 0 && (
                <ActionMenu label="Действия с проектом" actions={more} />
              )}
            </>
          )
        }
      />
      <ErrorBanner error={handover.error} />
      <PayrollNotice project={project} />
      <RecordTabs
        label="Разделы карточки"
        tabs={tabs}
        active={active}
        onChange={(next) => {
          setParams((current) => tabParams(next, current), { replace: true });
        }}
      />
      {dialog === 'edit' && (
        <EditProjectModal project={project} onClose={close} />
      )}
      {dialog === 'status' && <StatusModal project={project} onClose={close} />}
      {dialog === 'complexity' && (
        <ComplexityModal project={project} onClose={close} />
      )}
    </>
  );
}

export default function ProjectCardPage() {
  return <ProjectCard />;
}
