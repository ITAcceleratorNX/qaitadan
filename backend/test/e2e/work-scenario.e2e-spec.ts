import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import type {
  AcceptanceView,
  SubmissionView,
  WorkTaskView,
} from '../support/work';

interface VolumeView {
  assignmentId: string;
  scopeItemId: string;
  allocated: string | null;
  accepted: string;
  reserved: string;
  executionRemainder: string | null;
  available: string;
  completionPercent: string | null;
}

/**
 * Сквозной сценарий ТЗ §11 (ADR-28): проект с планом 10 роликов → монтажёру распределено
 * 10 → задача на 2 → сдача с длительностями → возврат → повторная сдача → приёмка →
 * факт 2, остаток 8 → повтор приёмки ничего не меняет → основание начисления без сумм.
 */
describe('Задачник: сквозной сценарий приёмки (ТЗ §11)', () => {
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

  it('10 роликов: задача на 2, возврат, приёмка версии 2 — факт 2, остаток 8, повтор не меняет факт', async () => {
    const reels = await t.prisma.workUnit.create({
      data: {
        code: 'SCENARIO_REEL',
        name: 'Ролик (сценарий)',
        quantityPrecision: 0,
        tracksDuration: true,
      },
    });
    const lead = await projectActor(t, Role.OPERATIONS_MARKETER);
    const editor = await projectActor(t, Role.PERFORMER);
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: lead.user.id,
      scope: [{ name: 'Reels', workUnitId: reels.id, volume: '10' }],
    });
    await assignProject(ops, project.id, lead);
    const assignment = await assignProject(ops, project.id, editor);
    const item = project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    expect(
      (await allocate(ops, project.id, item.id, assignment.id, '10')).status,
    ).toBe(200);

    const volumes = async () => {
      const rows = dataOf<VolumeView[]>(
        await ops.get(`/projects/${project.id}/volumes`).expect(200),
      );
      const row = rows.find((r) => r.assignmentId === assignment.id);
      if (!row) throw new Error('No volume row');
      return row;
    };

    // Задача на 2 резервирует 2 из 10
    let task = dataOf<WorkTaskView>(
      await lead.api
        .post('/tasks', {
          title: 'Смонтировать 2 ролика',
          projectId: project.id,
          projectPeriodId: project.latestPeriod.id,
          scopeItemId: item.id,
          assigneeEmployeeId: editor.employee.id,
          plannedVolume: '2',
        })
        .expect(201),
    );
    expect(task.assignmentId).toBe(assignment.id);
    expect(await volumes()).toMatchObject({
      allocated: '10',
      sharePercent: '100',
      accepted: '0',
      reserved: '2',
      available: '8',
    });

    // Сдача: без длительностей нельзя, с ними — версия 1
    task = dataOf<WorkTaskView>(
      await editor.api
        .post(`/tasks/${task.id}/start`, { version: task.version })
        .expect(200),
    );
    const noDurations = await editor.api
      .post(`/tasks/${task.id}/submit`, {
        version: task.version,
        result: 'Два ролика',
        quantity: '2',
      })
      .expect(422);
    expect(errorOf(noDurations).code).toBe('TASK_DURATIONS_REQUIRED');
    task = dataOf<WorkTaskView>(
      await editor.api
        .post(`/tasks/${task.id}/submit`, {
          version: task.version,
          result: 'Два ролика',
          links: ['https://drive.example/v1'],
          quantity: '2',
          items: [{ durationSeconds: 45 }, { durationSeconds: 65 }],
        })
        .expect(200),
    );
    expect(task.status).toBe('ON_REVIEW');

    // Возврат и повторная сдача — новая версия, первая не меняется
    task = dataOf<WorkTaskView>(
      await lead.api
        .post(`/tasks/${task.id}/rework`, {
          version: task.version,
          comment: 'Исправьте звук во втором ролике',
        })
        .expect(200),
    );
    expect(task.status).toBe('REWORK');
    task = dataOf<WorkTaskView>(
      await editor.api
        .post(`/tasks/${task.id}/submit`, {
          version: task.version,
          result: 'Звук исправлен',
          links: ['https://drive.example/v2'],
          quantity: '2',
          items: [{ durationSeconds: 50 }, { durationSeconds: 60 }],
        })
        .expect(200),
    );
    const versions = dataOf<SubmissionView[]>(
      await lead.api.get(`/tasks/${task.id}/submissions`).expect(200),
    );
    // Новые сверху; первая версия осталась как была
    expect(versions.map((v) => [v.seqNo, v.links])).toEqual([
      [2, ['https://drive.example/v2']],
      [1, ['https://drive.example/v1']],
    ]);
    const latest = versions[0];
    if (!latest) throw new Error('No second version');

    // Приёмка берёт последнюю версию: факт 2, остаток 8, резерва нет
    const accepted = dataOf<AcceptanceView>(
      await lead.api
        .post(`/tasks/${task.id}/accept`, { version: task.version })
        .expect(200),
    );
    expect(accepted.submissionId).toBe(latest.id);
    const acceptedTask = dataOf<WorkTaskView>(
      await lead.api.get(`/tasks/${task.id}`).expect(200),
    );
    expect(acceptedTask.status).toBe('ACCEPTED');
    const acceptance = await t.prisma.taskAcceptance.findUniqueOrThrow({
      where: { taskId: task.id },
    });
    expect(acceptance).toMatchObject({
      submissionId: latest.id,
      assignmentId: assignment.id,
      employeeId: editor.employee.id,
    });
    expect(acceptance.acceptedVolume.toString()).toBe('2');
    const after = await volumes();
    expect(after).toMatchObject({
      accepted: '2',
      reserved: '0',
      executionRemainder: '8',
      available: '8',
      completionPercent: '20',
    });

    // Двойное нажатие «Принять» (D9): повтор возвращает ту же приёмку, факт не растёт
    for (const version of [task.version, acceptedTask.version]) {
      const repeat = dataOf<AcceptanceView>(
        await lead.api
          .post(`/tasks/${task.id}/accept`, { version })
          .expect(200),
      );
      expect(repeat.id).toBe(accepted.id);
    }
    expect(await volumes()).toEqual(after);
    expect(
      await t.prisma.taskAcceptance.count({ where: { taskId: task.id } }),
    ).toBe(1);

    // Основание начисления: количество и длительности версии 2, ставка из назначения, сумм нет
    const bases = dataOf<{
      items: {
        taskId: string;
        quantity: string;
        durations: number[];
        submissionId: string;
        paymentTermId: string | null;
        rateStatus: string;
      }[];
    }>(
      await accountant
        .get(`/accrual-bases?projectId=${project.id}`)
        .expect(200),
    );
    const pinned = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: assignment.id },
    });
    expect(bases.items).toEqual([
      expect.objectContaining({
        taskId: task.id,
        quantity: '2',
        durations: [50, 60],
        submissionId: latest.id,
        paymentTermId: pinned.paymentTermId,
        rateStatus: pinned.paymentTermId ? 'AGREED' : 'NOT_AGREED',
      }),
    ]);
    expect(JSON.stringify(bases.items)).not.toMatch(/amount|price|margin/i);

    // Загрузка монтажёра: по единице «ролик» план 10, принято 2, 20 %
    const workload = dataOf<{
      units: {
        workUnitId: string | null;
        planned?: string;
        accepted?: string;
        completionPercent?: string | null;
      }[];
    }>(
      await ops
        .get(`/workload/employees/${editor.employee.id}?date=2026-12-02`)
        .expect(200),
    );
    expect(workload.units).toEqual([
      expect.objectContaining({
        workUnitId: reels.id,
        planned: '10',
        accepted: '2',
        completionPercent: '20',
      }),
    ]);
  });
});
