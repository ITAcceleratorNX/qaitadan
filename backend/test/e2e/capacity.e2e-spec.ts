import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import { createEmployee } from '../support/factories';
import {
  type ApiClient,
  type AuthSession,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';
import { createRole, loginWithRole } from '../support/role-settings';

interface NormView {
  id: string;
  projectRole: { code: string } | null;
  employee: { id: string } | null;
  direction: { code: string } | null;
  workUnit: { code: string } | null;
  value: string;
  validFrom: string;
  validTo: string | null;
}

const ANY_ID = '00000000-0000-4000-8000-000000000000';

describe('Нормативы загрузки и базовые ставки ролей (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let ceo: ApiClient;
  let smmId: string;
  let leadRoleId: string;
  let reelsId: string;

  beforeEach(async () => {
    t = await createTestApp();
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    ceo = clientFor(t.server, await loginAs(t.server, t.prisma, Role.CEO));
    const role = (code: string) =>
      t.prisma.projectRole.findUniqueOrThrow({ where: { code } });
    smmId = (await role('SMM')).id;
    leadRoleId = (await role('TEAM_LEAD')).id;
    reelsId = (
      await t.prisma.workUnit.findUniqueOrThrow({ where: { code: 'REELS' } })
    ).id;
  });

  afterEach(async () => {
    await t.close();
  });

  const projects = (
    subject: object,
    validFrom = '2026-01-01',
    value = '5',
  ) => ({
    ...subject,
    metric: 'MAX_ACTIVE_PROJECTS',
    value,
    validFrom,
  });

  const add = async (body: object) =>
    dataOf<NormView>(await ops.post('/capacity-norms', body).expect(201));

  async function list(client = ops, query = '') {
    const response = await client.get(`/capacity-norms?${query}`).expect(200);
    return dataOf<{ items: NormView[] }>(response).items;
  }

  it('новый норматив сменяет такой же с указанной даты, остальные не трогает', async () => {
    const role = { projectRoleId: smmId };
    const first = await add(projects(role));
    const inAdwave = await add(
      projects({ ...role, directionId: t.directions.ADWAVE }),
    );
    const units = await add({
      ...role,
      metric: 'UNITS_PER_MONTH',
      workUnitId: reelsId,
      value: '30.5',
      validFrom: '2026-01-01',
    });

    const second = await add(projects(role, '2026-12-01', '7'));

    expect(units).toMatchObject({
      workUnit: { code: 'REELS' },
      value: '30.5',
      validTo: null,
    });
    const byId = new Map((await list()).map((norm) => [norm.id, norm]));
    expect(byId.get(first.id)?.validTo).toBe('2026-11-30');
    expect(byId.get(second.id)?.validTo).toBeNull();
    expect(byId.get(inAdwave.id)).toEqual(inAdwave);
    expect(byId.get(units.id)).toEqual(units);
    expect(await auditChanges(t, 'CapacityNorm', first.id)).toEqual([
      { validTo: { from: null, to: '2026-11-30' } },
    ]);
  });

  it('на выбранный день действует только один из сменивших друг друга нормативов', async () => {
    const role = { projectRoleId: smmId };
    await add(projects(role));
    await add(projects(role, '2026-12-01', '7'));
    const valueOn = async (date: string) =>
      (await list(ops, `date=${date}`)).map(({ value }) => value);

    expect(await valueOn('2025-12-31')).toEqual([]);
    expect(await valueOn('2026-01-01')).toEqual(['5']);
    expect(await valueOn('2026-11-30')).toEqual(['5']);
    expect(await valueOn('2026-12-01')).toEqual(['7']);
  });

  it('фильтры по роли и сотруднику', async () => {
    const employee = await createEmployee(t.prisma);
    const role = await add(projects({ projectRoleId: smmId }));
    const personal = await add(projects({ employeeId: employee.id }));
    const ids = async (query: string) =>
      (await list(ops, query)).map(({ id }) => id);

    expect(await ids(`projectRoleId=${smmId}`)).toEqual([role.id]);
    expect(await ids(`employeeId=${employee.id}`)).toEqual([personal.id]);
  });

  it('в журнале нет имени сотрудника, только id (§12.4)', async () => {
    const employee = await createEmployee(t.prisma, {
      fullName: 'Секретная Фамилия',
    });

    const { id } = await add(projects({ employeeId: employee.id }));

    const [entry] = await t.prisma.auditLog.findMany({
      where: { entityId: id },
    });
    const changes = JSON.stringify(entry?.changes);
    expect(changes).toContain(employee.id);
    expect(changes).not.toContain('Секретная');
  });

  it('неверные нормативы отклоняются', async () => {
    const role = { projectRoleId: smmId };
    await add(projects(role));
    const units = { ...projects(role), metric: 'UNITS_PER_MONTH' };

    for (const [body, status, code] of [
      [projects(role), 409, 'CAPACITY_NORM_EXISTS'],
      [projects({}), 422, 'CAPACITY_NORM_SUBJECT_REQUIRED'],
      [units, 422, 'CAPACITY_NORM_UNIT_INVALID'],
      [
        projects({ ...role, workUnitId: reelsId }),
        422,
        'CAPACITY_NORM_UNIT_INVALID',
      ],
      [
        projects({ projectRoleId: leadRoleId }, '2026-01-01', '1.5'),
        422,
        'CAPACITY_NORM_VALUE_INVALID',
      ],
      [projects({ projectRoleId: ANY_ID }), 422, 'PROJECT_ROLE_NOT_AVAILABLE'],
      [projects({ employeeId: ANY_ID }), 422, 'EMPLOYEE_NOT_AVAILABLE'],
      [
        projects({ ...role, directionId: ANY_ID }),
        422,
        'DIRECTION_NOT_AVAILABLE',
      ],
      [{ ...units, workUnitId: ANY_ID }, 422, 'WORK_UNIT_NOT_AVAILABLE'],
      [projects(role, '2026-02-30'), 400, 'VALIDATION_FAILED'],
      [projects(role, '2026-03-01', '0'), 400, 'VALIDATION_FAILED'],
      [{ ...projects(role), value: 5 }, 400, 'VALIDATION_FAILED'],
    ] as const) {
      const response = await ops.post('/capacity-norms', body);
      expect([body, response.status, errorOf(response).code]).toEqual([
        body,
        status,
        code,
      ]);
    }
    expect(await list()).toHaveLength(1);
  });

  describe('доступ', () => {
    const ids = async (session: AuthSession) =>
      (await list(clientFor(t.server, session))).map(({ id }) => id).sort();

    it('тимлид видит нормативы ролей и своей команды в своих направлениях', async () => {
      const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
      await t.prisma.userRoleDirection.deleteMany({
        where: { userId: lead.user.id, directionId: t.directions.QAITADAN },
      });
      const own = await createEmployee(t.prisma, {
        managerUserId: lead.user.id,
      });
      const other = await createEmployee(t.prisma);
      const inDirection = (directionId: string) =>
        add(projects({ projectRoleId: smmId, directionId }));

      const visible = [
        await add(projects({ projectRoleId: smmId })),
        await inDirection(t.directions.ADWAVE),
        await add(projects({ employeeId: own.id })),
      ];
      await inDirection(t.directions.QAITADAN);
      await add(projects({ employeeId: other.id }));
      await add(
        projects({ employeeId: own.id, directionId: t.directions.QAITADAN }),
      );

      expect(await ids(lead)).toEqual(visible.map(({ id }) => id).sort());
    });

    it('нормативы читаются по области, меняет опер. директор', async () => {
      const readers: Role[] = [];
      for (const role of Object.values(Role)) {
        const client = clientFor(
          t.server,
          await loginAs(t.server, t.prisma, role),
        );
        const { status } = await client.get('/capacity-norms');
        if (status === 200) readers.push(role);
        if (role !== Role.OPERATIONS_DIRECTOR) {
          await client
            .post('/capacity-norms', projects({ projectRoleId: smmId }))
            .expect(403);
        }
      }

      expect(readers.sort()).toEqual([
        'CEO',
        'OPERATIONS_DIRECTOR',
        'PERFORMER',
        'TEAM_LEAD',
      ]);
    });

    it('базовые ставки видят CEO и опер. директор, право РОП не открывает справочник', async () => {
      await t.prisma.roleRateCard.create({
        data: {
          projectRoleId: smmId,
          baseSalary: '250000',
          plannedProjectsPerPerson: 5,
          ratePerProject: '50000',
          validFrom: new Date('2026-01-01'),
          reason: 'Тестовый тариф',
        },
      });
      const seen: Partial<Record<Role, unknown[]>> = {};
      for (const role of Object.values(Role)) {
        const response = await clientFor(
          t.server,
          await loginAs(t.server, t.prisma, role),
        ).get('/role-rate-cards');
        if (response.status === 200) {
          seen[role] = dataOf<{ items: unknown[] }>(response).items;
        }
      }

      const card = expect.objectContaining({
        projectRole: expect.objectContaining({ code: 'SMM' }) as unknown,
        direction: null,
        scheme: 'FIXED_PLUS_PER_PROJECT',
        baseSalary: '250000.00',
        plannedProjectsPerPerson: '5',
        ratePerProject: '50000.00',
        validFrom: '2026-01-01',
        validTo: null,
      }) as unknown;
      expect(seen).toEqual({
        CEO: [card],
        OPERATIONS_DIRECTOR: [card],
      });
      const salesHead = clientFor(
        t.server,
        await loginAs(t.server, t.prisma, Role.SALES_HEAD),
      );
      await salesHead.get('/role-rate-cards').expect(403);
    });
  });

  it('версии доступны по ID и истории, а делегирование права не зависит от компенсации', async () => {
    const specialization = await t.prisma.specialization.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    const first = dataOf<{ id: string }>(
      await ceo
        .post('/role-rate-cards', {
          specializationId: specialization.id,
          scheme: 'FIXED',
          baseSalary: '0',
          validFrom: '2026-01-01',
          reason: 'Согласованная базовая ставка',
        })
        .expect(201),
    );
    const next = dataOf<{ id: string }>(
      await ceo
        .post(`/role-rate-cards/${first.id}/versions`, {
          scheme: 'FIXED',
          baseSalary: '100000.00',
          validFrom: '2026-12-01',
          reason: 'Утверждён пересмотр тарифа',
        })
        .expect(201),
    );
    const ended = dataOf<{
      validTo: string | null;
      createdByName: string | null;
    }>(await ceo.get(`/role-rate-cards/${first.id}`).expect(200));
    expect(ended.validTo).toBe('2026-11-30');
    expect(ended.createdByName).toEqual(expect.any(String));
    expect(next.id).not.toBe(first.id);

    const reader = await createRole(ceo, {
      grants: [{ resource: 'base_rates', level: 'READ', scope: 'ALL' }],
    });
    const delegated = (await loginWithRole(t, reader.id)).api;
    await delegated.get(`/role-rate-cards/${first.id}`).expect(200);
    const filtered = dataOf<{ items: { id: string }[] }>(
      await delegated
        .get(`/role-rate-cards?specializationId=${specialization.id}`)
        .expect(200),
    );
    expect(filtered.items.map(({ id }) => id)).toEqual(
      expect.arrayContaining([first.id, next.id]),
    );
    const onDate = dataOf<{ items: { id: string }[] }>(
      await delegated.get('/role-rate-cards?date=2026-12-15').expect(200),
    );
    expect(onDate.items.map(({ id }) => id)).toContain(next.id);
    const history = dataOf<{ items: { id: string }[] }>(
      await delegated.get(`/role-rate-cards/${first.id}/history`).expect(200),
    );
    expect(history.items.map(({ id }) => id)).toEqual(
      expect.arrayContaining([first.id, next.id]),
    );
    await ceo
      .post(`/role-rate-cards/${next.id}/archive`, {
        reason: 'Справочник временно архивирован',
      })
      .expect(200);
    await ceo
      .post(`/role-rate-cards/${next.id}/restore`, {
        reason: 'Справочник восстановлен',
      })
      .expect(200);
    await delegated
      .post('/role-rate-cards', {
        specializationId: specialization.id,
        scheme: 'FIXED',
        baseSalary: '2',
        validFrom: '2027-01-01',
        reason: 'Тест отказа',
      })
      .expect(403);

    const noAccess = await createRole(ceo, { grants: [] });
    const denied = (await loginWithRole(t, noAccess.id)).api;
    await denied.get('/role-rate-cards').expect(403);
    await denied.get(`/role-rate-cards/${first.id}`).expect(403);
    await denied.get(`/role-rate-cards/${first.id}/history`).expect(403);
  });

  it('отклоняет несовместимые суммы, отрицательные деньги и дробные целые объёмы', async () => {
    const specialization = await t.prisma.specialization.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    const missing = await ceo.post('/role-rate-cards', {
      specializationId: specialization.id,
      scheme: 'FIXED',
      validFrom: '2030-01-01',
      reason: 'Проверка обязательного оклада',
    });
    expect([missing.status, errorOf(missing).code]).toEqual([
      422,
      'BASE_RATE_FIELDS_INVALID',
    ]);

    await ceo
      .post('/role-rate-cards', {
        specializationId: specialization.id,
        scheme: 'FIXED',
        baseSalary: '-1',
        validFrom: '2030-01-01',
        reason: 'Проверка отрицательной суммы',
      })
      .expect(400);

    const video = await t.prisma.workUnit.findUniqueOrThrow({
      where: { code: 'VIDEO' },
    });
    const fractional = await ceo.post('/role-rate-cards', {
      specializationId: specialization.id,
      scheme: 'PER_UNIT',
      workUnitId: video.id,
      tiers: [
        {
          fromVolume: '0',
          toVolume: '1.5',
          fromInclusive: true,
          toInclusive: true,
          rate: '0',
        },
      ],
      validFrom: '2030-01-01',
      reason: 'Проверка точности единицы',
    });
    expect([fractional.status, errorOf(fractional).code]).toEqual([
      422,
      'WORK_QUANTITY_PRECISION_INVALID',
    ]);
  });

  it('в гонке создаёт ровно одну версию одной области и отклоняет дублирующий период', async () => {
    const specialization = await t.prisma.specialization.findUniqueOrThrow({
      where: { code: 'DESIGNER' },
    });
    const body = {
      specializationId: specialization.id,
      scheme: 'FIXED',
      baseSalary: '0',
      validFrom: '2032-01-01',
      reason: 'Проверка конкурентного создания',
    };
    const responses = await Promise.all([
      ceo.post('/role-rate-cards', body),
      ceo.post('/role-rate-cards', body),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const cards = await t.prisma.roleRateCard.findMany({
      where: { specializationId: specialization.id },
    });
    expect(
      cards.filter(({ validFrom }) =>
        validFrom.toISOString().startsWith('2032-01-01'),
      ),
    ).toHaveLength(1);
  });
});
