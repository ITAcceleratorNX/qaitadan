import type { PayrollIssue } from './api';

/** Кому расчёт ничего не начисляет: без списка о них узнали бы только при выплате. */
export function Uncovered({
  issues,
  canAdjust,
}: {
  issues: PayrollIssue[];
  canAdjust: boolean;
}) {
  if (issues.length === 0) return null;
  return (
    <section className="hint is-warning" aria-label="Без начисления">
      <strong>Зарплата за проект не посчитана — {issues.length}</strong>
      <ul className="plain-list">
        {issues.map((i) => (
          <li key={`${i.periodId ?? ''}/${i.assignmentId ?? ''}`}>
            {i.employeeName} — {i.projectName}
          </li>
        ))}
      </ul>
      <span className="muted-line">
        Роли этих сотрудников нет в расчёте AdWave, поэтому их суммы не попадут
        в ведомость.{' '}
        {canAdjust
          ? 'Добавьте сумму кнопкой «Поправка или штраф».'
          : 'Сумму добавляет поправкой тот, у кого есть право на поправки.'}
      </span>
    </section>
  );
}
