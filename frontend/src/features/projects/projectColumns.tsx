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

/** Срок одной строкой: в списке важнее, до какого числа идёт проект */
function periodText({ startDate, endDate }: Project): string | null {
  if (endDate) return `до ${formatDate(endDate)}`;
  if (startDate) return `с ${formatDate(startDate)}`;
  return null;
}

/**
 * Колонки реестра: проект, статус, ответственный и срок. Направление и размер команды —
 * второй строкой под названием, сложность — в карточке. Ответ содержит только доступные
 * поля, поэтому строка показывает значение, лишь если оно есть.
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
          <div className="muted-line row-meta">
            {project.client && <span>{project.client.name}</span>}
            <ProjectDirection directionId={project.directionId} />
            {project.team && <span>Команда: {project.team.count}</span>}
          </div>
        </>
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
      key: 'responsible',
      header: 'Ответственный',
      render: ({ responsibleName }) =>
        responsibleName ? (
          <MemberBadge fullName={responsibleName} />
        ) : responsibleName === undefined ? (
          // Поле не пришло: сервер скрыл его по правам, а не «не назначен»
          <span className="muted-line">Нет доступа</span>
        ) : (
          <NotSet />
        ),
    },
    {
      key: 'period',
      header: 'Срок',
      render: (project) => periodText(project) ?? <NotSet />,
    },
  ];
}
