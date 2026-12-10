import { schemaWorkFixture, submitTask } from '../support/work-schema';
import { Prisma, PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
describe('Работа: связи, переходы и неизменяемая приёмка в PostgreSQL', () => {
  let database: TestDatabase;
  let db: PrismaClient;
  let runtime: PrismaClient;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
    runtime = new PrismaClient({
      datasourceUrl: database.urlFor('app_runtime'),
    });
  });
  afterAll(async () => {
    await runtime.$disconnect();
    await db.$disconnect();
    await database.drop();
  });
  const fixture = () => schemaWorkFixture(db);
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  function task(
    f: Fixture,
    extra: Partial<Prisma.TaskUncheckedCreateInput> = {},
  ) {
    return db.task.create({
      data: {
        title: 'Задача',
        projectId: f.project.id,
        projectPeriodId: f.period.id,
        assigneeEmployeeId: f.employee.id,
        assignerUserId: f.author,
        createdById: f.author,
        updatedById: f.author,
        ...extra,
      },
    });
  }
  async function inReview(f: Fixture) {
    const created = await task(f, { workUnitId: f.unit.id });
    await db.task.update({
      where: { id: created.id },
      data: { status: 'IN_PROGRESS' },
    });
    const submission = await submitTask(
      db,
      created,
      f.author,
      '1.125',
      new Date('2026-12-02T08:00:00Z'),
    );
    const reviewed = await db.task.findUniqueOrThrow({
      where: { id: created.id },
    });
    return Object.assign(reviewed, { submissionId: submission.id });
  }
  async function accepted(f: Fixture) {
    const reviewed = await inReview(f);
    const at = new Date('2026-12-02T09:00:00Z');
    const acceptance = await db.$transaction(async (tx) => {
      await tx.task.update({
        where: { id: reviewed.id },
        data: { status: 'ACCEPTED', acceptedAt: at },
      });
      return tx.taskAcceptance.create({
        data: {
          taskId: reviewed.id,
          employeeId: f.employee.id,
          acceptedById: f.author,
          acceptedAt: at,
          acceptedVolume: '1.125',
          submissionId: reviewed.submissionId,
          workUnitId: f.unit.id,
          projectPeriodId: f.period.id,
        },
      });
    });
    return { task: reviewed, acceptance };
  }
  it('отклоняет двойную, пустую и неоднозначную цепочку привязки', async () => {
    const f = await fixture();
    await expect(
      task(f, { projectId: null, projectPeriodId: null }),
    ).rejects.toThrow('ck_tasks_single_binding');
    await expect(task(f, { dealId: f.project.dealId })).rejects.toThrow(
      'ck_tasks_single_binding',
    );
    await expect(
      task(f, { projectPeriodId: null, scopeItemId: f.item.id }),
    ).rejects.toThrow('ck_tasks_binding_chain');
    await expect(
      task(f, { projectId: null, dealId: f.project.dealId }),
    ).rejects.toThrow('ck_tasks_binding_chain');
  });
  it('период и позиция принадлежат одному проекту', async () => {
    const f = await fixture();
    const other = await fixture();
    await expect(task(f, { projectPeriodId: other.period.id })).rejects.toThrow(
      'fk_tasks_period_project',
    );
    await expect(task(f, { scopeItemId: other.item.id })).rejects.toThrow(
      'fk_tasks_scope_item_period',
    );
  });
  it('положительный план требует единицу, позиция сохраняет свою единицу', async () => {
    const f = await fixture();
    await expect(task(f, { plannedVolume: '1' })).rejects.toThrow(
      'ck_tasks_volume',
    );
    await expect(
      task(f, { plannedVolume: '0', workUnitId: f.unit.id }),
    ).rejects.toThrow('ck_tasks_volume');
    await expect(
      task(f, { scopeItemId: f.item.id, workUnitId: f.unit.id }),
    ).rejects.toThrow();
  });
  it('основание задачи не переписывается, статусы не перескакивают', async () => {
    const f = await fixture();
    const row = await task(f);
    await expect(
      db.task.update({
        where: { id: row.id },
        data: { workUnitId: f.unit.id },
      }),
    ).rejects.toThrow();
    await expect(
      db.task.update({
        where: { id: row.id },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      }),
    ).rejects.toThrow();
    await expect(
      db.task.update({
        where: { id: row.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelReason: 'Отмена',
        },
      }),
    ).rejects.toThrow();
  });
  it('ACCEPTED нельзя зафиксировать без приёмки даже прямым SQL', async () => {
    const f = await fixture();
    const row = await inReview(f);
    await expect(
      db.task.update({
        where: { id: row.id },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      }),
    ).rejects.toThrow();
    expect(
      (await db.task.findUniqueOrThrow({ where: { id: row.id } })).status,
    ).toBe('ON_REVIEW');
  });
  it('приёмка копирует текущего постановщика, сотрудника и контекст, ошибочная строка откатывается', async () => {
    const f = await fixture();
    const row = await inReview(f);
    const other = await fixture();
    const at = new Date();
    await expect(
      db.$transaction(async (tx) => {
        await tx.task.update({
          where: { id: row.id },
          data: { status: 'ACCEPTED', acceptedAt: at },
        });
        await tx.taskAcceptance.create({
          data: {
            taskId: row.id,
            employeeId: f.employee.id,
            acceptedById: other.author,
            acceptedAt: at,
            acceptedVolume: '1.125',
            submissionId: row.submissionId,
            workUnitId: f.unit.id,
            projectPeriodId: f.period.id,
          },
        });
      }),
    ).rejects.toThrow();
    expect(await db.taskAcceptance.count({ where: { taskId: row.id } })).toBe(
      0,
    );
  });
  it('сохранённая приёмка, принятая задача и её исполнитель неизменяемы', async () => {
    const f = await fixture();
    const row = await accepted(f);
    await expect(
      db.taskAcceptance.update({
        where: { id: row.acceptance.id },
        data: { acceptedVolume: '2' },
      }),
    ).rejects.toThrow();
    await expect(
      db.taskAcceptance.delete({ where: { id: row.acceptance.id } }),
    ).rejects.toThrow();
    await expect(
      db.task.update({
        where: { id: row.task.id },
        data: { status: 'REWORK', acceptedAt: null },
      }),
    ).rejects.toThrow();
    await expect(
      runtime.taskAcceptance.update({
        where: { id: row.acceptance.id },
        data: { comment: 'Нельзя' },
      }),
    ).rejects.toThrow();
    await expect(
      runtime.task.delete({ where: { id: row.task.id } }),
    ).rejects.toThrow();
  });
  it('история append-only, имеет порядок и не описывает чужой текущий статус', async () => {
    const f = await fixture();
    const row = await task(f);
    const h = await db.taskStatusHistory.create({
      data: {
        taskId: row.id,
        seqNo: 1,
        toStatus: 'ASSIGNED',
        changedById: f.author,
      },
    });
    await expect(
      db.taskStatusHistory.update({
        where: { id: h.id },
        data: { comment: 'Подмена' },
      }),
    ).rejects.toThrow();
    await expect(
      db.taskStatusHistory.delete({ where: { id: h.id } }),
    ).rejects.toThrow();
    await expect(
      db.taskStatusHistory.create({
        data: {
          taskId: row.id,
          seqNo: 2,
          toStatus: 'ON_REVIEW',
          changedById: f.author,
        },
      }),
    ).rejects.toThrow();
    await expect(db.task.delete({ where: { id: row.id } })).rejects.toThrow(
      'fk_task_history_task',
    );
  });

  it('в «Поставлена» из работы возвращается только задача стратсессии, и она одна на проект', async () => {
    const f = await fixture();
    const ordinary = await task(f);
    await db.task.update({
      where: { id: ordinary.id },
      data: { status: 'IN_PROGRESS' },
    });
    await expect(
      db.task.update({
        where: { id: ordinary.id },
        data: { status: 'ASSIGNED' },
      }),
    ).rejects.toThrow(/Invalid task transition/);
    const system = await task(f, {
      type: 'STRATEGY_SESSION',
      projectPeriodId: null,
    });
    await db.task.update({
      where: { id: system.id },
      data: { status: 'IN_PROGRESS' },
    });
    await db.task.update({
      where: { id: system.id },
      data: { status: 'ASSIGNED' },
    });
    await expect(
      task(f, { type: 'STRATEGY_SESSION', projectPeriodId: null }),
    ).rejects.toThrow(/uq_tasks_strategy_session|23505|Unique/);
  });
});
