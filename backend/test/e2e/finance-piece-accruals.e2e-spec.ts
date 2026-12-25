import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createPaymentTerm } from '../support/factories';
import {
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import type { AcceptanceView, WorkTaskView } from '../support/work';

type Actor = Awaited<ReturnType<typeof projectActor>>;

/**
 * ТЗ финансов §4, §11 (ADR-29 D1–D2): приёмка задачи создаёт сдельную строку в той же
 * транзакции. Ролики 30, 50, 75 сек. → 3 500 + 5 500 + 7 500 = 16 500 ₸, строка на каждый ролик
 * (ADR-36 п. 3).
 */
describe('Финансы: сдельное начисление при приёмке', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let opsUserId: string;
  let lead: Actor;
  let reels: { id: string };
  let project: Awaited<ReturnType<typeof signedProject>>['project'];

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    const director = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
    ops = director.api;
    opsUserId = director.user.id;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    reels = await t.prisma.workUnit.create({
      data: {
        code: 'PIECE_REEL',
        name: 'Ролик (сдельно)',
        quantityPrecision: 0,
        tracksDuration: true,
      },
    });
    lead = await projectActor(t, Role.OPERATIONS_MARKETER);
    ({ project } = await signedProject(t, ops, accountant, {
      responsibleUserId: lead.user.id,
      scope: [{ name: 'Reels', workUnitId: reels.id, volume: '20' }],
    }));
    await assignProject(ops, project.id, lead);
  });
  afterAll(async () => {
    await t.close();
  });

  /** Монтажёр в проекте; с тарифом по длительности, если `withTerms`. */
  async function editor(withTerms: boolean) {
    const actor = await projectActor(t, Role.PERFORMER);
    const term = withTerms
      ? await createPaymentTerm(t.prisma, actor.employee.id, {
          scheme: 'PER_UNIT',
          fixedAmount: null,
          workUnitId: reels.id,
          tierBasis: 'ITEM_DURATION',
          tiers: {
            create: [
              { fromVolume: '1', toVolume: '45', rate: '3500' },
              {
                fromVolume: '45',
                toVolume: '60',
                toInclusive: true,
                rate: '5500',
              },
              {
                fromVolume: '60',
                toVolume: null,
                fromInclusive: false,
                rate: '7500',
              },
            ],
          },
        })
      : null;
    const assignment = await assignProject(ops, project.id, actor);
    const item = project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    expect(
      (await allocate(ops, project.id, item.id, assignment.id, '3')).status,
    ).toBe(200);
    return { actor, term, assignment, item };
  }

  /** Задача на 3 ролика сдана с длительностями и ждёт приёмки. */
  async function submitted(
    member: Awaited<ReturnType<typeof editor>>,
    durations: number[],
  ) {
    let task = dataOf<WorkTaskView>(
      await lead.api
        .post('/tasks', {
          title: 'Смонтировать ролики',
          projectId: project.id,
          projectPeriodId: project.latestPeriod.id,
          scopeItemId: member.item.id,
          assigneeEmployeeId: member.actor.employee.id,
          plannedVolume: String(durations.length),
        })
        .expect(201),
    );
    task = dataOf<WorkTaskView>(
      await member.actor.api
        .post(`/tasks/${task.id}/start`, { version: task.version })
        .expect(200),
    );
    return dataOf<WorkTaskView>(
      await member.actor.api
        .post(`/tasks/${task.id}/submit`, {
          version: task.version,
          result: 'Ролики готовы',
          links: ['https://drive.example/reels'],
          quantity: String(durations.length),
          items: durations.map((durationSeconds) => ({ durationSeconds })),
        })
        .expect(200),
    );
  }

  it('подтверждённый месяц не принимает строк: приёмка откатывается целиком; после переоткрытия — 16 500 ₸, строка на ролик', async () => {
    const member = await editor(true);
    const task = await submitted(member, [30, 50, 75]);
    const month = new Date('2026-12-01');
    await t.prisma.accrualPeriod.create({ data: { month } });
    await t.prisma.accrualPeriod.update({
      where: { month },
      data: {
        status: 'CONFIRMED',
        confirmedById: opsUserId,
        confirmedAt: new Date(),
      },
    });
    const closed = await lead.api
      .post(`/tasks/${task.id}/accept`, { version: task.version })
      .expect(409);
    expect(errorOf(closed).code).toBe('ACCRUAL_PERIOD_CLOSED');
    expect(
      await t.prisma.taskAcceptance.count({ where: { taskId: task.id } }),
    ).toBe(0);
    expect(
      (await t.prisma.task.findUniqueOrThrow({ where: { id: task.id } }))
        .status,
    ).toBe('ON_REVIEW');

    await t.prisma.accrualPeriod.update({
      where: { month },
      data: {
        status: 'OPEN',
        confirmedById: null,
        confirmedAt: null,
        reopenReason: 'Приёмка за декабрь',
      },
    });
    const acceptance = dataOf<AcceptanceView>(
      await lead.api
        .post(`/tasks/${task.id}/accept`, { version: task.version })
        .expect(200),
    );
    const rows = await t.prisma.accrual.findMany({
      where: { taskAcceptanceId: acceptance.id },
      orderBy: { unitNo: 'asc' },
    });
    expect(
      rows.map((row) => [
        row.unitNo,
        row.idempotencyKey,
        row.amount?.toFixed(2),
        row.amountKzt?.toFixed(2),
      ]),
    ).toEqual([
      [1, `acceptance:${acceptance.id}:PER_UNIT:1`, '3500.00', '3500.00'],
      [2, `acceptance:${acceptance.id}:PER_UNIT:2`, '5500.00', '5500.00'],
      [3, `acceptance:${acceptance.id}:PER_UNIT:3`, '7500.00', '7500.00'],
    ]);
    const row = rows[1];
    if (!row) throw new Error('No accrual');
    expect(row).toMatchObject({
      kind: 'PER_UNIT',
      status: 'DRAFT',
      employeeId: member.actor.employee.id,
      projectId: project.id,
      projectPeriodId: project.latestPeriod.id,
      assignmentId: member.assignment.id,
      paymentTermId: member.term?.id,
      taskAcceptanceId: acceptance.id,
      blockerCode: null,
      currency: 'KZT',
      createdById: lead.user.id,
      formulaVersion: 'accruals-v3',
    });
    expect(row.quantity?.toString()).toBe('1');
    expect(row.accrualMonth).toEqual(month);
    expect(row.breakdown).toMatchObject({
      formula: 'tier(durationSeconds)',
      position: 2,
      durationSeconds: 50,
    });
    expect(row.paymentTermSnapshot).toMatchObject({
      scheme: 'PER_UNIT',
      tierBasis: 'ITEM_DURATION',
    });
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'Accrual', entityId: row.id, action: 'CREATE' },
      }),
    ).toBe(1);

    // Повтор «Принять» возвращает ту же приёмку и не создаёт вторую строку
    const repeat = dataOf<AcceptanceView>(
      await lead.api
        .post(`/tasks/${task.id}/accept`, { version: task.version })
        .expect(200),
    );
    expect(repeat.id).toBe(acceptance.id);
    expect(
      await t.prisma.accrual.count({
        where: { taskAcceptanceId: acceptance.id },
      }),
    ).toBe(3);
  });

  it('ставка не согласована — приёмка проходит, строка «Требует уточнения» без суммы', async () => {
    const member = await editor(false);
    const task = await submitted(member, [30]);
    const acceptance = dataOf<AcceptanceView>(
      await lead.api
        .post(`/tasks/${task.id}/accept`, { version: task.version })
        .expect(200),
    );
    const row = await t.prisma.accrual.findUniqueOrThrow({
      where: { idempotencyKey: `acceptance:${acceptance.id}:PER_UNIT` },
    });
    expect(row).toMatchObject({
      status: 'NEEDS_REVIEW',
      blockerCode: 'RATE_NOT_AGREED',
      amount: null,
      amountKzt: null,
      paymentTermId: null,
    });
  });
});
