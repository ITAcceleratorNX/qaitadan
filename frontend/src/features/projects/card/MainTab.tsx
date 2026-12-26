import { formatDate, formatDateTime } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { MemberBadge } from '../../../shared/ui/MemberBadge';
import { NotSet, OrNotSet } from '../../../shared/ui/Versions';
import { useReferences } from '../../references/ReferencesContext';
import type { Project } from '../api';
import { ProjectDirection } from '../ProjectDirection';
import { PeriodFactsSection } from './PeriodFactsSection';
import { Section } from './Section';

function Check({ done, children }: { done: boolean; children: string }) {
  return (
    <li>
      <StatusBadge tone={done ? 'success' : 'neutral'}>
        {done ? 'Готово' : 'Ждёт'}
      </StatusBadge>{' '}
      {children}
    </li>
  );
}

/**
 * «Основное»: сроки, ответственный, сложность и что осталось до работы. Поля, которых
 * нет в ответе (нет права), не показываются.
 */
export function MainTab({
  project,
  onComplexity,
}: {
  project: Project;
  /** Есть, если можно оценить сложность */
  onComplexity?: () => void;
}) {
  const { label } = useReferences();
  const session = project.strategySession;
  const requiresSession = project.rules?.requiresStrategySession === true;
  return (
    <>
      <Section id="project-general" title="Общие данные">
        <dl className="detail-grid">
          <div>
            <dt>Клиент</dt>
            <dd>{project.client?.name ?? <NotSet />}</dd>
          </div>
          <div>
            <dt>Направление</dt>
            <dd>
              <ProjectDirection directionId={project.directionId} />
            </dd>
          </div>
          <div>
            <dt>Срок</dt>
            <dd>
              {project.startDate ? (
                `${formatDate(project.startDate)} — ${
                  project.endDate ? formatDate(project.endDate) : '…'
                }`
              ) : (
                <NotSet />
              )}
            </dd>
          </div>
          {project.responsibleName !== undefined && (
            <div>
              <dt>Ответственный</dt>
              <dd>
                {project.responsibleName ? (
                  <MemberBadge fullName={project.responsibleName} />
                ) : (
                  <NotSet />
                )}
              </dd>
            </div>
          )}
          {project.code !== undefined && (
            <div>
              <dt>Код</dt>
              <dd>
                <OrNotSet value={project.code} />
              </dd>
            </div>
          )}
          {project.launchedAt && (
            <div>
              <dt>Запущен</dt>
              <dd>{formatDateTime(project.launchedAt)}</dd>
            </div>
          )}
        </dl>
        {project.description && <p>{project.description}</p>}
      </Section>

      {project.complexity && (
        <Section
          id="project-complexity"
          title="Сложность"
          action={
            onComplexity && (
              <Button variant="secondary" size="sm" onClick={onComplexity}>
                Оценить
              </Button>
            )
          }
        >
          <dl className="detail-grid">
            <div>
              <dt>Уровень</dt>
              <dd>{project.complexity.name ?? 'Не определена'}</dd>
            </div>
            {project.complexity.assessedAt && (
              <div>
                <dt>Оценена</dt>
                <dd>{formatDateTime(project.complexity.assessedAt)}</dd>
              </div>
            )}
          </dl>
          {project.complexity.comment && <p>{project.complexity.comment}</p>}
        </Section>
      )}

      {project.teamConfirmedAt !== undefined && (
        <Section id="project-readiness" title="Подготовка к работе">
          <p className="hint">
            Статус: {label('projectStatus', project.status ?? '')}. В работу
            проект переводят вручную, когда всё готово.
          </p>
          <ul className="check-list">
            <Check done={Boolean(project.responsibleUserId)}>
              Назначен ответственный
            </Check>
            <Check done={Boolean(project.teamConfirmedAt)}>
              Утверждён состав команды
            </Check>
            {requiresSession && (
              <Check done={session?.status === 'HELD'}>
                Проведена стратсессия
              </Check>
            )}
          </ul>
        </Section>
      )}

      {project.team && (
        <Section id="project-team-summary" title="Команда">
          {project.team.members.length === 0 ? (
            <p className="hint">Участники ещё не назначены.</p>
          ) : (
            <ul className="team-member-list">
              {project.team.members.map((member) => (
                <li key={`${member.employeeId}-${member.roleName}`}>
                  <MemberBadge fullName={member.employeeName} />{' '}
                  <span className="muted-line">{member.roleName}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      <PeriodFactsSection project={project} />
    </>
  );
}
