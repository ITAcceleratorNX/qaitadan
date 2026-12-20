import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime, formatQuantity } from '../../../shared/lib/format';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { NotSet } from '../../../shared/ui/Versions';
import { Section } from '../../projects/card/Section';
import type { Task } from '../api';
import { isCounted, isOverdue } from '../statuses';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="entity-card-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

/**
 * Основное о задаче: контекст, люди, срок, план и факт. Задача по сделке показывает
 * только название сделки — без суммы и этапа продажи.
 */
export function TaskSummary({
  task,
  unit,
  now,
}: {
  task: Task;
  unit: string;
  now: Date;
}) {
  return (
    <Section id="task-summary" title="Задача">
      <div className="entity-card-body">
        <Row label={task.projectId ? 'Проект' : 'Сделка'}>
          {/* Задачу видно и без доступа к проекту: тогда проект — без ссылки */}
          {task.projectId && task.context.linked ? (
            <Link to={`/projects/list/${task.projectId}`}>
              {task.context.title}
            </Link>
          ) : (
            task.context.title
          )}
        </Row>
        <Row label="Исполнитель">{task.assigneeName}</Row>
        <Row label="Постановщик">{task.assignerName}</Row>
        <Row label="Срок">
          {task.dueAt ? formatDateTime(task.dueAt) : <NotSet />}
          {isOverdue(task, now) && (
            <>
              {' '}
              <StatusBadge tone="danger">Просрочена</StatusBadge>
            </>
          )}
        </Row>
        {task.plannedVolume && (
          <Row label="План">
            {formatQuantity(task.plannedVolume)} {unit}
            {!isCounted(task) && ' (не учитывается в объёме)'}
          </Row>
        )}
        {task.acceptance && (
          <Row label="Принято">
            {task.acceptance.acceptedVolume === '0'
              ? formatDateTime(task.acceptance.acceptedAt)
              : `${formatQuantity(task.acceptance.acceptedVolume)} ${unit}, ${formatDateTime(task.acceptance.acceptedAt)}`}
          </Row>
        )}
        {task.cancelReason && (
          <Row label="Причина отмены">{task.cancelReason}</Row>
        )}
      </div>
      {task.description && <p className="pre-line">{task.description}</p>}
    </Section>
  );
}
