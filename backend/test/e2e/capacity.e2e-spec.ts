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
  let smmId: string;
  let leadRoleId: string;
  let reelsId: string;

  beforeAll(async () => {
    t = await createTestApp();
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    const role = (code: string) =>
      t.prisma.projectRole.findUniqueOrThrow({ where: { code } });
    smmId = (await role('SMM')).id;
    leadRoleId = (await role('TEAM_LEAD')).id;
    reelsId = (
      await t.prisma.workUnit.findUniqueOrThrow({ where: { code: 'REELS' } })
    ).id;
  });

  afterEach(async () => {
    await t.prisma.capacityNorm.deleteMany();
  });

  afterAll(async () => {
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

    it('нормативы видят CEO, опер. директор и тимлид, меняет опер. директор', async () => {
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
        'TEAM_LEAD',
      ]);
    });

    it('базовые ставки ролей видят только CEO и опер. директор, РОП — ни одной', async () => {
      await t.prisma.roleRateCard.create({
        data: {
          projectRoleId: smmId,
          baseSalary: '250000',
          plannedProjectsPerPerson: '5',
          ratePerProject: '50000',
          validFrom: new Date('2026-01-01'),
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
        baseSalary: '250000.00',
        plannedProjectsPerPerson: '5',
        ratePerProject: '50000.00',
        validFrom: '2026-01-01',
        validTo: null,
      }) as unknown;
      expect(seen).toEqual({
        CEO: [card],
        OPERATIONS_DIRECTOR: [card],
        // Право РОП — только на себя, поэтому раздел открыт, но пуст
        SALES_HEAD: [],
      });
    });
  });
});
