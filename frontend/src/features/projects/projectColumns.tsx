import { Link } from 'react-router-dom';
import { formatDate } from '../../shared/lib/format';
import type { Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { MemberBadge } from '../../shared/ui/MemberBadge';
import { NotSet } from '../../shared/ui/Versions';
import { useReferences } from '../references/ReferencesContext';
import type { Project } from './api';
import { ProjectDirection } from './ProjectDirection';
import { STATUS_TONE } from './statuses';

/**
 * Колонки реестра. Ответ содержит только доступные поля, поэтому колонка показывает
 * значение, лишь если оно есть: без права на карточку остаётся название и статус.
 */
export function useProjectColumns(): Column<Project>[] {
  const { label } = useReferences();
  return [
    {
      key: 'name',
      header: 'Проект',
      render: (project) => (
        <>
          <Link to={`/projects/list/${project.id}`}>{project.name}</Link>
          {project.client && (
            <div className="muted-line">{project.client.name}</div>
          )}
        </>
      ),
    },
    {
      key: 'direction',
      header: 'Направление',
      render: ({ directionId }) => (
        <ProjectDirection directionId={directionId} />
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      render: ({ status }) =>
        status && (
          <StatusBadge tone={STATUS_TONE[status]}>
            {label('projectStatus', status)}
          </StatusBadge>
        ),
    },
    {
      key: 'period',
      header: 'Срок',
      render: ({ startDate, endDate }) =>
        startDate ? (
          `${formatDate(startDate)} — ${endDate ? formatDate(endDate) : '…'}`
        ) : (
          <NotSet />
        ),
    },
    {
      key: 'responsible',
      header: 'Ответственный',
      render: ({ responsibleName }) =>
        responsibleName ? (
          <MemberBadge fullName={responsibleName} />
        ) : (
          <NotSet />
        ),
    },
    {
      key: 'complexity',
      header: 'Сложность',
      render: ({ complexity }) =>
        complexity?.name ?? <span className="muted-line">Не определена</span>,
    },
    {
      key: 'team',
      header: 'Команда',
      align: 'end',
      render: ({ team }) => (team ? team.count : '—'),
    },
  ];
}
