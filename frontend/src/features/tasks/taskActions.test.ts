import type { Permission } from '../auth/AuthContext';
import { taskFixture } from '../../test/task';
import { taskActions } from './taskActions';

const LEAD = { userId: 'u-lead', employeeId: 'e-lead' };
const EDITOR = { userId: 'u-editor', employeeId: 'e-editor' };
const OTHER = { userId: 'u-other', employeeId: 'e-other' };
const ASSIGNER = { userId: 'u-lead', employeeId: null };

const grants =
  (...permissions: Permission[]) =>
  (permission: Permission) =>
    permissions.includes(permission);

describe('действия карточки задачи', () => {
  it('исполнитель начинает назначенную и сдаёт в работе или на доработке', () => {
    const can = grants('task.execute', 'task.review');
    expect(taskActions(taskFixture(), can, EDITOR)).toMatchObject({
      start: true,
      submit: false,
      review: false,
    });
    for (const status of ['IN_PROGRESS', 'REWORK'] as const)
      expect(taskActions(taskFixture({ status }), can, EDITOR).submit).toBe(
        true,
      );
    // Чужую задачу исполнитель не сдаёт
    expect(
      taskActions(taskFixture({ status: 'IN_PROGRESS' }), can, OTHER).submit,
    ).toBe(false);
  });

  it('проверяющий решает только по задаче на проверке и не по своей', () => {
    const can = grants('task.review');
    const onReview = taskFixture({ status: 'ON_REVIEW' });
    expect(taskActions(onReview, can, LEAD).review).toBe(true);
    expect(taskActions(onReview, can, EDITOR).review).toBe(false);
    // Пока задача на проверке, поля не правятся
    expect(taskActions(onReview, can, LEAD).edit).toBe(false);
  });

  it('удалить можно только назначенную, отменить — начатую; закрытые не меняются', () => {
    const can = grants('task.cancel', 'task.delete', 'task.create');
    expect(taskActions(taskFixture(), can, ASSIGNER)).toMatchObject({
      remove: true,
      cancel: false,
      reassign: true,
    });
    expect(
      taskActions(taskFixture({ status: 'IN_PROGRESS' }), can, ASSIGNER),
    ).toMatchObject({ remove: false, cancel: true });
    expect(
      Object.values(
        taskActions(taskFixture({ status: 'ACCEPTED' }), can, ASSIGNER),
      ).some(Boolean),
    ).toBe(false);
  });

  it('задачу стратсессии ведёт пункт проекта: кнопок нет даже у организатора', () => {
    const can = grants(
      'task.execute',
      'task.review',
      'task.create',
      'task.cancel',
      'task.delete',
    );
    const system = taskFixture({ type: 'STRATEGY_SESSION' });
    expect(Object.values(taskActions(system, can, EDITOR))).not.toContain(true);
  });

  it('за исполнителя без учётной записи сдаёт проверяющий, за сотрудника с учётной записью — нет', () => {
    const lead = (p: string) => p === 'task.review';
    const external = taskFixture({ assigneeHasAccount: false });
    expect(taskActions(external, lead, LEAD).submitOnBehalf).toBe(true);
    expect(
      taskActions({ ...external, status: 'ON_REVIEW' }, lead, LEAD)
        .submitOnBehalf,
    ).toBe(false);
    expect(taskActions(taskFixture(), lead, LEAD).submitOnBehalf).toBe(false);
  });

  it('чужую задачу видно, но правит, принимает, отменяет и удаляет только постановщик', () => {
    const can = grants(
      'task.review',
      'task.cancel',
      'task.delete',
      'task.create',
    );
    const director = { userId: 'u-ops', employeeId: 'e-ops' };
    for (const status of ['ASSIGNED', 'IN_PROGRESS', 'ON_REVIEW'] as const)
      expect(
        Object.values(taskActions(taskFixture({ status }), can, director)),
      ).not.toContain(true);
    // Право переназначения не зависит от того, кто поставил задачу
    expect(
      taskActions(taskFixture(), grants('task.reassign'), director).reassign,
    ).toBe(true);
  });
});
