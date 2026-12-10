import type { Permission } from '../auth/AuthContext';
import { taskFixture } from '../../test/task';
import { taskActions } from './taskActions';

const grants =
  (...permissions: Permission[]) =>
  (permission: Permission) =>
    permissions.includes(permission);

describe('действия карточки задачи', () => {
  it('исполнитель начинает назначенную и сдаёт в работе или на доработке', () => {
    const can = grants('task.execute', 'task.review');
    expect(taskActions(taskFixture(), can, 'e-editor')).toMatchObject({
      start: true,
      submit: false,
      review: false,
    });
    for (const status of ['IN_PROGRESS', 'REWORK'] as const)
      expect(taskActions(taskFixture({ status }), can, 'e-editor').submit).toBe(
        true,
      );
    // Чужую задачу исполнитель не сдаёт
    expect(
      taskActions(taskFixture({ status: 'IN_PROGRESS' }), can, 'e-other')
        .submit,
    ).toBe(false);
  });

  it('проверяющий решает только по задаче на проверке и не по своей', () => {
    const can = grants('task.review');
    const onReview = taskFixture({ status: 'ON_REVIEW' });
    expect(taskActions(onReview, can, 'e-lead').review).toBe(true);
    expect(taskActions(onReview, can, 'e-editor').review).toBe(false);
    // Пока задача на проверке, поля не правятся
    expect(taskActions(onReview, can, 'e-lead').edit).toBe(false);
  });

  it('удалить можно только назначенную, отменить — начатую; закрытые не меняются', () => {
    const can = grants('task.cancel', 'task.delete', 'task.create');
    expect(taskActions(taskFixture(), can, null)).toMatchObject({
      remove: true,
      cancel: false,
      reassign: true,
    });
    expect(
      taskActions(taskFixture({ status: 'IN_PROGRESS' }), can, null),
    ).toMatchObject({ remove: false, cancel: true });
    expect(
      Object.values(
        taskActions(taskFixture({ status: 'ACCEPTED' }), can, null),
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
    expect(Object.values(taskActions(system, can, 'e-editor'))).not.toContain(
      true,
    );
  });

  it('за исполнителя без учётной записи сдаёт проверяющий, за сотрудника с учётной записью — нет', () => {
    const lead = (p: string) => p === 'task.review';
    const external = taskFixture({ assigneeHasAccount: false });
    expect(taskActions(external, lead, 'e-lead').submitOnBehalf).toBe(true);
    expect(
      taskActions({ ...external, status: 'ON_REVIEW' }, lead, 'e-lead')
        .submitOnBehalf,
    ).toBe(false);
    expect(taskActions(taskFixture(), lead, 'e-lead').submitOnBehalf).toBe(
      false,
    );
  });
});
