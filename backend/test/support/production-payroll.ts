import { randomUUID } from 'node:crypto';
import type { TestApp } from './app';
import { type ApiClient, dataOf } from './http';
import {
  type ScopeLine,
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from './projects';
import { createRole, loginWithRole } from './role-settings';
import { Role } from './roles';
import { salesActor } from './sales';
import { type WorkTaskView, submitTask } from './work';

export interface PayrollRunView {
  readonly id: string;
  readonly versionNo: number;
  readonly status: string;
  readonly trigger: string;
  readonly recipientCount: number;
  readonly issueCount: number;
  readonly awaitingCount: number;
  readonly createdAt: string;
  readonly refreshedAt: string;
}
type Actor = Awaited<ReturnType<typeof projectActor>>;

export const RUNS = '/finance/production-payroll/runs';

/** Договорный период проектов стенда — весь декабрь 2026 года. */
export const DECEMBER = '2026-12-01';

/**
 * Production для расчёта зарплаты: роли с правами по умолчанию и действия через API, чтобы
 * тест описывал события — согласовали ставку, приняли ролики, пересчитали месяц.
 */
export async function payrollStand(t: TestApp) {
  const directionId = t.directions.QAITADAN;
  const ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
  const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  const financier = await salesActor(t, [Role.FINANCIER]);
  // Целое число штук без длительности: сдавать можно любое количество одной задачей
  const unit = await t.prisma.workUnit.findFirstOrThrow({
    where: { isActive: true, quantityPrecision: 0, tracksDuration: false },
  });

  const term = async ({ employee }: Actor, fields: object) =>
    dataOf<{ id: string }>(
      await ops
        .post(`/employees/${employee.id}/payment-terms`, {
          validFrom: DECEMBER,
          reason: 'Согласовано',
          ...fields,
        })
        .expect(201),
    ).id;

  /** Проект с одной позицией объёма и ответственным на окладе 100 000 ₸. */
  const project = async (
    scope: Partial<ScopeLine> = {},
    options: { readonly managerId?: string } = {},
  ) => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    await term(owner, { scheme: 'FIXED', fixedAmount: '100000.00' });
    const { project: created } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
      ...(options.managerId ? { ownerId: options.managerId } : {}),
      scope: [{ name: 'Ролики', workUnitId: unit.id, volume: '20', ...scope }],
    });
    await assignProject(ops, created.id, owner);
    const [item] = created.latestPeriod.items;
    if (!item) throw new Error('No scope item');
    return { id: created.id, period: created.latestPeriod, item, owner };
  };
  type Project = Awaited<ReturnType<typeof project>>;

  const join = async (
    to: Project,
    worker: Actor,
    plan?: string,
    validFrom?: string,
  ) => {
    const assignment = await assignProject(ops, to.id, worker, validFrom);
    if (plan)
      expect(
        (await allocate(ops, to.id, to.item.id, assignment.id, plan)).status,
      ).toBe(200);
    return assignment;
  };

  /** Ставка проекта, выбранная в назначении: сама она к роли не прикрепляется. */
  const agree = async (worker: Actor, assignmentId: string, fields: object) => {
    const paymentTermId = await term(worker, {
      scheme: 'PER_PROJECT',
      assignmentId,
      ...fields,
    });
    const { version, validFrom } =
      await t.prisma.projectAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
      });
    await ops
      .put(`/project-assignments/${assignmentId}/payment-term`, {
        version,
        paymentTermId,
        validFrom: validFrom.toISOString().slice(0, 10),
        reason: 'Согласовано',
      })
      .expect(200);
  };

  const accept = async (to: Project, worker: Actor, volume: string) => {
    const task = dataOf<WorkTaskView>(
      await to.owner.api
        .post('/tasks', {
          title: 'Монтаж',
          projectId: to.id,
          projectPeriodId: to.period.id,
          scopeItemId: to.item.id,
          assigneeEmployeeId: worker.employee.id,
          plannedVolume: volume,
        })
        .expect(201),
    );
    const { version } = await submitTask(worker.api, task);
    await to.owner.api
      .post(`/tasks/${task.id}/accept`, { version })
      .expect(200);
    return task;
  };

  /** Поправки по умолчанию никому не выданы: роль с ними создаёт компания. */
  const adjuster = async () => {
    const ceo = (await salesActor(t, [Role.CEO])).api;
    const role = await createRole(ceo, {
      grants: [
        { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
        { resource: 'accrual_adjustments', level: 'ALLOWED', scope: 'ALL' },
      ],
    });
    return (await loginWithRole(t, role.id)).api;
  };

  /** Договорный период переехал на другие даты: основание месяца появляется или исчезает. */
  const movePeriod = ({ period }: Project, startsOn: string, endsOn: string) =>
    t.prisma.projectPeriod.updateMany({
      where: { id: period.id },
      data: {
        startsOn: new Date(startsOn),
        endsOn: new Date(endsOn),
        prolongationDueOn: new Date(startsOn),
      },
    });

  const active = (month = DECEMBER) =>
    t.prisma.payrollRun.findFirst({
      where: { directionId, month: new Date(month), status: 'ACTIVE' },
    });
  /** Запрос расчёта: по умолчанию — от действующей версии и с новым ключом. */
  const request = async (
    overrides: object = {},
    api: ApiClient = financier.api,
  ) => {
    const month = 'month' in overrides ? String(overrides.month) : DECEMBER;
    return api.post(RUNS, {
      directionId,
      month,
      expectedVersion: (await active(month))?.versionNo ?? null,
      idempotencyKey: randomUUID(),
      ...overrides,
    });
  };
  const calculate = async (overrides: object = {}) => {
    const response = await request(overrides);
    expect(response.status).toBe(201);
    return dataOf<PayrollRunView>(response);
  };
  /** Строки версии по одному получателю: вид, состояние и сумма. */
  const lines = async (runId: string, { employee }: Actor) =>
    (
      await t.prisma.payrollRunLine.findMany({
        where: { runId, employeeId: employee.id },
        orderBy: { lineKey: 'asc' },
      })
    ).map((line) => ({
      ...line,
      amount: line.amount?.toFixed(2) ?? null,
      calculatedAmount: line.calculatedAmount?.toFixed(2) ?? null,
    }));

  return {
    directionId,
    ops,
    accountant,
    financier,
    unit,
    person: () => projectActor(t, Role.PERFORMER),
    term,
    project,
    join,
    agree,
    accept,
    adjuster,
    movePeriod,
    active,
    request,
    calculate,
    lines,
  };
}
export type PayrollStand = Awaited<ReturnType<typeof payrollStand>>;
