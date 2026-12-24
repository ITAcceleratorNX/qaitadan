import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createPaymentTerm } from '../support/factories';
import {
  type AssignmentView,
  type ProjectView,
  allocate,
  assignProject,
  projectActor,
  projectContract,
  signedProject,
} from '../support/projects';

interface TeamRow extends AssignmentView {
  endComment: string | null;
  paymentTerm?: { id: string; individual: boolean } | null;
  rateStatus?: string;
}
interface Candidate {
  employeeId: string;
  activeProjects: number;
  visibleProjects: { id: string; name: string }[];
  inProject: boolean;
  maxActiveProjects?: string | null;
}

/** Состав проекта (ТЗ проектов §4–5, ADR-27 D3–D6). */
describe('Проекты: состав команды, ставки, подбор и объёмы', () => {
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
  const team = async (api: ApiClient, projectId: string) =>
    dataOf<{ items: TeamRow[] }>(
      await api.get(`/projects/${projectId}/assignments?limit=100`).expect(200),
    ).items;
  const fresh = async (assignmentId: string) =>
    t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
    });

  it('замена требует причину и хранит её в истории команды', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const first = await projectActor(t, Role.PERFORMER);
    const next = await projectActor(t, Role.PERFORMER);
    const assignment = await assignProject(ops, project.id, first);
    const body = {
      version: assignment.version,
      employeeId: next.employee.id,
      projectRoleId: next.projectRole.id,
    };
    await ops
      .post(`/project-assignments/${assignment.id}/replace`, body)
      .expect(400);
    await ops
      .post(`/project-assignments/${assignment.id}/replace`, {
        ...body,
        comment: '   ',
      })
      .expect(400);
    await ops
      .post(`/project-assignments/${assignment.id}/replace`, {
        ...body,
        comment: 'Перегружен на другом проекте',
      })
      .expect(200);
    const replaced = (await team(ops, project.id)).find(
      (row) => row.id === assignment.id,
    );
    expect(replaced).toMatchObject({
      endReason: 'REPLACED',
      endComment: 'Перегружен на другом проекте',
    });
    // БД не принимает замену без причины даже в обход API
    await expect(
      t.prisma.$executeRaw`
        UPDATE project_assignments SET end_comment = NULL WHERE id = ${assignment.id}::uuid
      `,
    ).rejects.toThrow();
  });

  it('закрепляет однозначные базовые условия, ставку видит только compensation.read', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const member = await projectActor(t, Role.PERFORMER);
    // Глобальная фиксированная и точная по специализации и направлению: берётся точная
    await createPaymentTerm(t.prisma, member.employee.id, {
      reason: 'Оклад',
    });
    const term = await createPaymentTerm(t.prisma, member.employee.id, {
      scheme: 'PER_PROJECT',
      fixedAmount: null,
      perProjectAmount: '50000.00',
      specializationId: member.projectRole.specializationId,
      directionId: t.directions.QAITADAN,
      reason: 'Базовая ставка SMM',
    });
    const assignment = await assignProject(ops, project.id, member);
    expect((await fresh(assignment.id)).paymentTermId).toBe(term.id);
    expect(
      (await team(ops, project.id)).find((row) => row.id === assignment.id),
    ).toMatchObject({
      paymentTerm: { id: term.id, individual: false },
      rateStatus: 'AGREED',
    });
    // Новая версия справочника закреплённое значение не меняет
    await t.prisma.paymentTerm.update({
      where: { id: term.id },
      data: { validTo: new Date('2026-12-31') },
    });
    expect((await fresh(assignment.id)).paymentTermId).toBe(term.id);

    // Участник видит команду, но не ставки
    const row = (await team(member.api, project.id)).find(
      (r) => r.id === assignment.id,
    );
    expect(row).toBeDefined();
    expect(row).not.toHaveProperty('paymentTerm');
    expect(row).not.toHaveProperty('rateStatus');
  });

  it('при неоднозначных условиях ставка «Не согласована», опер. директор выбирает её вручную', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const member = await projectActor(t, Role.PERFORMER);
    const other = await projectActor(t, Role.PERFORMER);
    // Две схемы на одном уровне точности: выбирать за человека нельзя
    for (const scheme of ['FIXED', 'PER_PROJECT'] as const)
      await createPaymentTerm(t.prisma, member.employee.id, {
        scheme,
        fixedAmount: scheme === 'FIXED' ? '100000.00' : null,
        perProjectAmount: scheme === 'PER_PROJECT' ? '50000.00' : null,
        reason: 'Две схемы',
      });
    const assignment = await assignProject(ops, project.id, member);
    expect(
      (await team(ops, project.id)).find((row) => row.id === assignment.id),
    ).toMatchObject({ paymentTerm: null, rateStatus: 'NOT_AGREED' });

    // Индивидуальная ставка заводится API условий оплаты с назначением (Finance)
    const { validFrom } = await fresh(assignment.id);
    const start = validFrom.toISOString().slice(0, 10);
    const terms = `/employees/${member.employee.id}/payment-terms`;
    const individual = (body: Record<string, unknown>) =>
      ops.post(terms, {
        scheme: 'FIXED',
        fixedAmount: '300000.00',
        reason: 'Ставка сайтолога по проекту',
        validFrom: start,
        assignmentId: assignment.id,
        ...body,
      });
    expect(errorOf(await individual({ validFrom: '2026-01-01' })).code).toBe(
      'PAYMENT_TERMS_ASSIGNMENT_INVALID',
    );
    expect(
      errorOf(
        await ops.post(`/employees/${other.employee.id}/payment-terms`, {
          scheme: 'FIXED',
          fixedAmount: '1.00',
          reason: 'Чужое назначение',
          validFrom: start,
          assignmentId: assignment.id,
        }),
      ).code,
    ).toBe('PAYMENT_TERMS_ASSIGNMENT_INVALID');
    const manual = dataOf<{ id: string; assignmentId: string }>(
      await individual({}).expect(201),
    );
    expect(manual.assignmentId).toBe(assignment.id);
    // Базовые условия и условия назначения — разные списки
    const listed = async (query: string) =>
      dataOf<{ items: { id: string }[] }>(
        await ops.get(`${terms}?${query}`).expect(200),
      ).items.map(({ id }) => id);
    expect(await listed(`assignmentId=${assignment.id}`)).toEqual([manual.id]);
    expect(await listed('limit=100')).not.toContain(manual.id);
    const foreign = await createPaymentTerm(t.prisma, other.employee.id, {
      reason: 'Чужие условия',
    });
    const choose = (paymentTermId: string | null, reason?: string) =>
      fresh(assignment.id).then((row) =>
        ops.put(`/project-assignments/${assignment.id}/payment-term`, {
          version: row.version,
          paymentTermId,
          ...(reason === undefined ? {} : { reason }),
        }),
      );
    expect((await choose(manual.id)).status).toBe(400);
    expect(
      errorOf(await choose(foreign.id, 'Ошибка').then((r) => r)).code,
    ).toBe('ASSIGNMENT_PAYMENT_TERM_INVALID');
    expect((await choose(manual.id, 'Согласовано с CEO')).status).toBe(200);
    expect(
      (await team(ops, project.id)).find((row) => row.id === assignment.id),
    ).toMatchObject({
      paymentTerm: { id: manual.id, individual: true },
      rateStatus: 'AGREED',
    });
    const audit = await t.prisma.auditLog.findFirstOrThrow({
      where: { entityType: 'ProjectAssignment', entityId: assignment.id },
      orderBy: { occurredAt: 'desc' },
    });
    expect(audit.reason).toBe('Согласовано с CEO');
    // Без compensation.write ставку не меняют
    const marketer = await projectActor(t, Role.OPERATIONS_MARKETER);
    await marketer.api
      .put(`/project-assignments/${assignment.id}/payment-term`, {
        version: 1,
        paymentTermId: null,
        reason: 'x',
      })
      .expect(403);
  });

  describe('ставка согласована после назначения (ADR-27 D5)', () => {
    interface Saved {
      id: string;
      projectRates: { filled: number; missing: number };
    }
    const perProject = {
      scheme: 'PER_PROJECT',
      perProjectAmount: '50000.00',
      reason: 'Согласована ставка',
    };
    const add = (
      api: ApiClient,
      employeeId: string,
      body: Record<string, unknown> = {},
    ) =>
      api.post(`/employees/${employeeId}/payment-terms`, {
        ...perProject,
        validFrom: '2026-12-01',
        ...body,
      });
    const start = async () => {
      const { project } = await signedProject(t, ops, accountant);
      const member = await projectActor(t, Role.PERFORMER);
      const assignment = await assignProject(ops, project.id, member);
      expect((await fresh(assignment.id)).paymentTermId).toBeNull();
      return { project, member, assignment, employeeId: member.employee.id };
    };

    it('закрепляется сама и пишется в журнал; следующая версия её не меняет', async () => {
      const { assignment, employeeId } = await start();
      const { version } = await fresh(assignment.id);
      const saved = dataOf<Saved>(await add(ops, employeeId).expect(201));
      expect(saved.projectRates).toEqual({ filled: 1, missing: 0 });
      expect(await fresh(assignment.id)).toMatchObject({
        paymentTermId: saved.id,
        version: version + 1,
      });
      const audit = await t.prisma.auditLog.findFirstOrThrow({
        where: { entityType: 'ProjectAssignment', entityId: assignment.id },
        orderBy: { occurredAt: 'desc' },
      });
      expect(audit.reason).toBe('Согласована ставка');

      const next = dataOf<Saved>(
        await ops
          .post(`/employees/${employeeId}/payment-terms/${saved.id}/versions`, {
            ...perProject,
            perProjectAmount: '70000.00',
            validFrom: '2027-01-01',
          })
          .expect(201),
      );
      expect(next.projectRates).toEqual({ filled: 0, missing: 0 });
      expect((await fresh(assignment.id)).paymentTermId).toBe(saved.id);
    });

    it('ставка позже начала назначения не подставляется и считается оставшейся', async () => {
      const { assignment, employeeId } = await start();
      const saved = dataOf<Saved>(
        await add(ops, employeeId, { validFrom: '2026-12-25' }).expect(201),
      );
      expect(saved.projectRates).toEqual({ filled: 0, missing: 1 });
      expect((await fresh(assignment.id)).paymentTermId).toBeNull();
    });

    it('оклад не подставляется, а рядом с окладом ставку выбирает человек', async () => {
      const { assignment, employeeId } = await start();
      const salary = dataOf<Saved>(
        await add(ops, employeeId, {
          scheme: 'FIXED',
          perProjectAmount: undefined,
          fixedAmount: '200000.00',
        }).expect(201),
      );
      expect(salary.projectRates).toEqual({ filled: 0, missing: 1 });
      const rate = dataOf<Saved>(await add(ops, employeeId).expect(201));
      expect(rate.projectRates).toEqual({ filled: 0, missing: 1 });
      expect((await fresh(assignment.id)).paymentTermId).toBeNull();
    });

    it('завершённый проект и ушедший участник не меняются', async () => {
      const closed = await start();
      await t.prisma.project.update({
        where: { id: closed.project.id },
        data: { status: 'TERMINATED', closedAt: new Date('2026-12-02') },
      });
      const gone = await start();
      await t.prisma.projectAssignment.update({
        where: { id: gone.assignment.id },
        data: { validTo: new Date('2026-12-20'), endReason: 'REMOVED' },
      });
      for (const { employeeId, assignment } of [closed, gone]) {
        const saved = dataOf<Saved>(await add(ops, employeeId).expect(201));
        expect(saved.projectRates).toEqual({ filled: 0, missing: 0 });
        expect((await fresh(assignment.id)).paymentTermId).toBeNull();
      }
    });

    it('одновременно с ручным выбором: ставка закреплена, ошибок сервера нет', async () => {
      const { assignment, employeeId } = await start();
      const { version } = await fresh(assignment.id);
      const [saved, manual] = await Promise.all([
        add(ops, employeeId),
        ops.put(`/project-assignments/${assignment.id}/payment-term`, {
          version,
          paymentTermId: null,
          reason: 'Уточняем',
        }),
      ]);
      expect(saved.status).toBe(201);
      expect([200, 409]).toContain(manual.status);
      expect((await fresh(assignment.id)).paymentTermId).toBe(
        dataOf<Saved>(saved).id,
      );
    });
  });

  it('подбор: подходящие специалисты направления, их проекты; норматив — ориентир', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const busy = await projectActor(t, Role.PERFORMER);
    const free = await projectActor(t, Role.PERFORMER);
    const adwave = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
    });
    await assignProject(ops, project.id, busy);
    const candidates = dataOf<{ items: Candidate[] }>(
      await ops
        .get(
          `/projects/${project.id}/candidates?projectRoleId=${busy.projectRole.id}&limit=100`,
        )
        .expect(200),
    ).items;
    const ids = candidates.map((c) => c.employeeId);
    expect(ids).toEqual(
      expect.arrayContaining([busy.employee.id, free.employee.id]),
    );
    expect(ids).not.toContain(adwave.employee.id);
    expect(
      candidates.find((c) => c.employeeId === busy.employee.id),
    ).toMatchObject({
      activeProjects: 1,
      inProject: true,
      visibleProjects: [{ id: project.id, name: project.name }],
    });
    expect(
      candidates.find((c) => c.employeeId === free.employee.id),
    ).toMatchObject({
      activeProjects: 0,
      inProject: false,
      visibleProjects: [],
    });
    // Без права подбора — нет и списка
    await busy.api
      .get(
        `/projects/${project.id}/candidates?projectRoleId=${busy.projectRole.id}`,
      )
      .expect(403);
  });

  it('Adwave: проект берёт один тимлид, второй получает «уже взят»', async () => {
    const { project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    const crew = async () => {
      const lead = await projectActor(t, Role.TEAM_LEAD, {
        directionId: t.directions.ADWAVE,
      });
      const target = await projectActor(t, Role.PERFORMER, {
        directionId: t.directions.ADWAVE,
        projectRoleCode: 'TARGETOLOGIST',
        managerUserId: lead.user.id,
      });
      return { lead, target };
    };
    const crews = [await crew(), await crew()];
    const [first] = crews;
    if (!first) throw new Error('No crew');
    const handed = dataOf<ProjectView>(
      await ops
        .post(`/projects/${project.id}/handover`, { version: project.version })
        .expect(200),
    );
    // Тимлид видит только таргетологов своей команды
    const own = dataOf<{ items: Candidate[] }>(
      await first.lead.api
        .get(
          `/projects/${project.id}/target-candidates?projectRoleId=${first.target.projectRole.id}`,
        )
        .expect(200),
    ).items.map((c) => c.employeeId);
    expect(own).toEqual([first.target.employee.id]);

    const take = ({ lead, target }: (typeof crews)[number], version: number) =>
      lead.api.post(`/projects/${project.id}/target-assignments`, {
        version,
        employeeId: target.employee.id,
        projectRoleId: target.projectRole.id,
      });
    const results = await Promise.all(
      crews.map((c) => take(c, handed.version)),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = crews[results.findIndex((r) => r.status === 201)];
    const loser = crews[results.findIndex((r) => r.status === 409)];
    if (!winner || !loser) throw new Error('No race result');
    const current = dataOf<ProjectView>(
      await ops.get(`/projects/${project.id}`).expect(200),
    );
    const retry = await take(loser, current.version);
    expect(retry.status).toBe(409);
    expect(errorOf(retry).code).toBe('PROJECT_ALREADY_CLAIMED');
    expect(current.responsibleUserId).toBe(winner.lead.user.id);
  });

  it('объёмы: распределено и остаток по позиции, замена не удваивает объём', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const first = await projectActor(t, Role.PERFORMER);
    const next = await projectActor(t, Role.PERFORMER);
    const assignment = await assignProject(ops, project.id, first);
    const item = project.latestPeriod.items.find(
      (i) => i.plannedVolume === '8',
    );
    if (!item) throw new Error('No scope item');
    await allocate(ops, project.id, item.id, assignment.id, '3').then((r) => {
      expect(r.status).toBe(200);
    });
    const remainder = async () =>
      dataOf<{
        items: {
          id: string;
          allocatedVolume?: string;
          unallocatedVolume?: string;
        }[];
      }>(
        await ops
          .get(`/projects/${project.id}/scope-items?limit=100`)
          .expect(200),
      ).items.find((i) => i.id === item.id);
    expect(await remainder()).toMatchObject({
      allocatedVolume: '3',
      unallocatedVolume: '5',
    });
    const replacement = dataOf<AssignmentView>(
      await ops
        .post(`/project-assignments/${assignment.id}/replace`, {
          version: assignment.version,
          employeeId: next.employee.id,
          projectRoleId: next.projectRole.id,
          comment: 'Отпуск',
        })
        .expect(200),
    );
    await allocate(ops, project.id, item.id, replacement.id, '3').then((r) => {
      expect(r.status).toBe(200);
    });
    expect(await remainder()).toMatchObject({
      allocatedVolume: '3',
      unallocatedVolume: '5',
    });
    // Исполнитель видит только свой объём, остатка ему не показывают
    const own = dataOf<{ items: Record<string, unknown>[] }>(
      await next.api.get(`/projects/${project.id}/scope-items`).expect(200),
    ).items[0];
    expect(own).not.toHaveProperty('unallocatedVolume');
  });

  it('«Подбор команды»: сделки на согласовании договора и число кандидатов', async () => {
    const fixture = await projectContract(t, ops);
    const member = await projectActor(t, Role.PERFORMER);
    const deal = await t.prisma.deal.findUniqueOrThrow({
      where: { id: fixture.deal.id },
    });
    await ops
      .post(`/deals/${deal.id}/assignments`, {
        version: deal.version,
        employeeId: member.employee.id,
        projectRoleId: member.projectRole.id,
      })
      .expect(201);
    const rows = dataOf<{ items: { dealId: string; candidates: number }[] }>(
      await ops.get('/preliminary-teams?limit=100').expect(200),
    ).items;
    expect(rows.find((r) => r.dealId === deal.id)).toMatchObject({
      candidates: 1,
    });
    await member.api.get('/preliminary-teams').expect(403);
  });
});
