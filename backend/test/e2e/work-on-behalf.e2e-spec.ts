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
import type { SubmissionView, WorkTaskView } from '../support/work';

/** Сдача за внешнего исполнителя без учётной записи (решение В5, ADR-28). */
describe('Задачник: сдача постановщиком за исполнителя', () => {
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

  it('постановщик вносит версию с основанием и принимает; исполнителю с учётной записью — нельзя', async () => {
    const lead = await projectActor(t, Role.OPERATIONS_MARKETER);
    const external = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'VIDEOGRAPHER',
    });
    const staff = await projectActor(t, Role.PERFORMER, {
      projectRoleCode: 'VIDEOGRAPHER',
    });
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: lead.user.id,
    });
    await assignProject(ops, project.id, lead);
    await assignProject(ops, project.id, external);
    await assignProject(ops, project.id, staff);
    // Подрядчик работает без входа в CRM
    await t.prisma.employee.update({
      where: { id: external.employee.id },
      data: { userId: null },
    });
    const create = async (employeeId: string) =>
      dataOf<WorkTaskView>(
        await lead.api
          .post('/tasks', {
            title: 'Снять интервью',
            projectId: project.id,
            assigneeEmployeeId: employeeId,
          })
          .expect(201),
      );
    const body = (task: WorkTaskView) => ({
      version: task.version,
      result: 'Исходники в облаке',
      links: ['https://drive.example.com/interview'],
      onBehalfReason: 'Подрядчик прислал ссылку в Telegram',
    });

    const task = await create(external.employee.id);
    expect(task).toMatchObject({ assigneeHasAccount: false });
    await lead.api
      .post(`/tasks/${task.id}/submit-on-behalf`, {
        ...body(task),
        onBehalfReason: ' ',
      })
      .expect(400);
    // Не постановщик за исполнителя не сдаёт, даже с правом проверки
    const foreign = await ops
      .post(`/tasks/${task.id}/submit-on-behalf`, body(task))
      .expect(403);
    expect(errorOf(foreign).code).toBe('TASK_REVIEW_FORBIDDEN');

    const submitted = dataOf<WorkTaskView>(
      await lead.api
        .post(`/tasks/${task.id}/submit-on-behalf`, body(task))
        .expect(200),
    );
    expect(submitted.status).toBe('ON_REVIEW');
    const [version] = dataOf<(SubmissionView & { onBehalfReason: string })[]>(
      await lead.api.get(`/tasks/${task.id}/submissions`).expect(200),
    );
    expect(version).toMatchObject({
      seqNo: 1,
      employeeId: external.employee.id,
      submittedById: lead.user.id,
      onBehalfReason: 'Подрядчик прислал ссылку в Telegram',
      links: ['https://drive.example.com/interview'],
    });
    await lead.api
      .post(`/tasks/${task.id}/accept`, { version: submitted.version })
      .expect(200);

    const own = await create(staff.employee.id);
    expect(own).toMatchObject({ assigneeHasAccount: true });
    const refused = await lead.api
      .post(`/tasks/${own.id}/submit-on-behalf`, body(own))
      .expect(403);
    expect(errorOf(refused).code).toBe('TASK_ON_BEHALF_FORBIDDEN');
  });
});
