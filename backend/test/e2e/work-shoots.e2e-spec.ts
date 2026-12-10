import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import type { EventView, WorkTaskView } from '../support/work';

interface ShootView extends EventView {
  type: string;
  taskId: string | null;
  approverUserId: string | null;
  startsAt: string;
}

const SLOT = {
  title: 'Съёмка в кофейне',
  startsAt: '2026-12-08T05:00:00.000Z',
  endsAt: '2026-12-08T08:00:00.000Z',
  locationOrUrl: 'Алматы, Абая 10',
};

/** Выезды задач в календаре с согласующим (ADR-28 D7, ТЗ §10). */
describe('Задачник: выезды', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });

  async function team(withSmm: boolean) {
    const lead = await projectActor(t, Role.OPERATIONS_MARKETER);
    const shooter = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'VIDEOGRAPHER',
    });
    const smm = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'SMM',
    });
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: lead.user.id,
    });
    await assignProject(ops, project.id, lead);
    await assignProject(ops, project.id, shooter);
    if (withSmm) await assignProject(ops, project.id, smm);
    const task = dataOf<WorkTaskView>(
      await lead.api
        .post('/tasks', {
          title: 'Снять бэкстейдж',
          projectId: project.id,
          assigneeEmployeeId: shooter.employee.id,
        })
        .expect(201),
    );
    return { lead, shooter, smm, project, task };
  }

  it('исполнитель назначает выезд, SMM согласует, перенос сбрасывает согласование', async () => {
    const { lead, shooter, smm, task } = await team(true);

    const shoot = dataOf<ShootView>(
      await shooter.api.put(`/tasks/${task.id}/shoot`, SLOT).expect(200),
    );
    expect(shoot).toMatchObject({
      type: 'SHOOT',
      taskId: task.id,
      approverUserId: smm.user.id,
      status: 'PLANNED',
      approvedById: null,
    });
    // Выезд сразу в календаре постановщика, исполнителя и согласующего
    expect(shoot.participants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: lead.user.id }),
        expect.objectContaining({ employeeId: shooter.employee.id }),
        expect.objectContaining({ userId: smm.user.id }),
      ]),
    );
    const calendar = dataOf<{ items: ShootView[] }>(
      await smm.api.get(`/events?taskId=${task.id}`).expect(200),
    );
    expect(calendar.items.map((e) => e.id)).toEqual([shoot.id]);

    // Согласует только согласующий, и не через маршрут стратсессии
    const foreign = await lead.api
      .post(`/events/${shoot.id}/approve-shoot`, { version: shoot.version })
      .expect(403);
    expect(errorOf(foreign).code).toBe('SHOOT_APPROVE_FORBIDDEN');
    const approved = dataOf<ShootView>(
      await smm.api
        .post(`/events/${shoot.id}/approve-shoot`, { version: shoot.version })
        .expect(200),
    );
    expect(approved).toMatchObject({
      status: 'CONFIRMED',
      approvedById: smm.user.id,
    });

    // Второй выезд не создаётся: без версии — конфликт, с версией — перенос того же
    expect(
      errorOf(
        await shooter.api.put(`/tasks/${task.id}/shoot`, SLOT).expect(409),
      ).code,
    ).toBe('CONCURRENT_MODIFICATION');
    const moved = dataOf<ShootView>(
      await lead.api
        .put(`/tasks/${task.id}/shoot`, {
          ...SLOT,
          startsAt: '2026-12-09T05:00:00.000Z',
          endsAt: '2026-12-09T08:00:00.000Z',
          version: approved.version,
        })
        .expect(200),
    );
    expect(moved).toMatchObject({
      id: shoot.id,
      status: 'PLANNED',
      approvedById: null,
      startsAt: '2026-12-09T05:00:00.000Z',
    });
    expect(await t.prisma.event.count({ where: { taskId: task.id } })).toBe(1);
    const audit = await t.prisma.auditLog.count({
      where: { entityType: 'Event', entityId: shoot.id },
    });
    expect(audit).toBe(3);
  });

  it('без SMM в проекте согласующего выбирают из команды; посторонний выезд не назначит', async () => {
    const { lead, shooter, smm, task } = await team(false);

    const missing = await shooter.api
      .put(`/tasks/${task.id}/shoot`, SLOT)
      .expect(422);
    expect(errorOf(missing).code).toBe('SHOOT_APPROVER_REQUIRED');
    // SMM не в команде этого проекта — согласовать его выезды не может
    const outsider = await shooter.api
      .put(`/tasks/${task.id}/shoot`, { ...SLOT, approverUserId: smm.user.id })
      .expect(422);
    expect(errorOf(outsider).code).toBe('EVENT_PARTICIPANT_INVALID');

    const shoot = dataOf<ShootView>(
      await shooter.api
        .put(`/tasks/${task.id}/shoot`, {
          ...SLOT,
          approverUserId: lead.user.id,
        })
        .expect(200),
    );
    expect(shoot.approverUserId).toBe(lead.user.id);

    // Стратсессионные маршруты выезд не трогают
    const viaStrategy = await lead.api
      .post(`/events/${shoot.id}/approve`, { version: shoot.version })
      .expect(403);
    expect(errorOf(viaStrategy).code).toBe('STRATEGY_SESSION_FORBIDDEN');
  });

  it('отмена с причиной оставляет выезд в истории, новый назначается; отмена задачи снимает выезд', async () => {
    const { lead, shooter, task } = await team(true);
    const first = dataOf<ShootView>(
      await shooter.api.put(`/tasks/${task.id}/shoot`, SLOT).expect(200),
    );
    // Причина обязательна: пустую отсекает проверка запроса
    await shooter.api
      .post(`/tasks/${task.id}/shoot/cancel`, {
        version: first.version,
        reason: ' ',
      })
      .expect(400);
    const cancelled = dataOf<ShootView>(
      await shooter.api
        .post(`/tasks/${task.id}/shoot/cancel`, {
          version: first.version,
          reason: 'Клиент перенёс открытие',
        })
        .expect(200),
    );
    expect(cancelled).toMatchObject({ id: first.id, status: 'CANCELLED' });

    // Без версии: прежний выезд отменён, назначается новый
    const second = dataOf<ShootView>(
      await shooter.api.put(`/tasks/${task.id}/shoot`, SLOT).expect(200),
    );
    expect(second.id).not.toBe(first.id);
    expect(await t.prisma.event.count({ where: { taskId: task.id } })).toBe(2);

    // Отменяют только начатую задачу
    const current = dataOf<WorkTaskView>(
      await shooter.api
        .post(`/tasks/${task.id}/start`, { version: task.version })
        .expect(200),
    );
    await lead.api
      .post(`/tasks/${task.id}/cancel`, {
        version: current.version,
        reason: 'Съёмку отменил клиент',
      })
      .expect(200);
    expect(
      await t.prisma.event.findUniqueOrThrow({ where: { id: second.id } }),
    ).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'Съёмку отменил клиент',
    });
  });
});
