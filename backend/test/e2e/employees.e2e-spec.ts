import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import { createEmployee, createUser } from '../support/factories';
import {
  type AuthSession,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface EmployeeView {
  id: string;
  consent: object | null;
}

const ANY_ID = '00000000-0000-4000-8000-000000000000';
const NEW_EMPLOYEE = {
  fullName: 'Айгуль Тестова',
  category: 'STAFF',
  specializations: ['SMM'],
};

/** Кто какие поля видит — в employee-visibility.e2e-spec.ts. */
describe('Сотрудники: карточка и список (e2e)', () => {
  let t: TestApp;
  let ops: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
  });

  afterAll(async () => {
    await t.close();
  });

  const as = (session: AuthSession) => clientFor(t.server, session);

  const post = (body: object, session = ops) =>
    as(session).post('/employees', body);

  const patch = (id: string, body: object, session = ops) =>
    as(session).patch(`/employees/${id}`, body);

  async function list(query: string) {
    const response = await as(ops).get(`/employees?${query}`).expect(200);
    return dataOf<{ items: EmployeeView[] }>(response).items;
  }

  it('создаёт сотрудника без учётной записи; создание есть в журнале', async () => {
    const response = await post({
      ...NEW_EMPLOYEE,
      email: '  aigul@agency.kz ',
      phone: '',
      directionIds: [t.directions.ADWAVE],
      consent: {
        givenOn: '2026-12-01',
        basis: 'EMPLOYMENT_CONTRACT',
        documentRef: 'Договор № 15',
      },
    }).expect(201);

    const employee = dataOf<EmployeeView>(response);
    expect(employee).toMatchObject({
      email: 'aigul@agency.kz',
      phone: null,
      account: null,
      directions: [{ code: 'ADWAVE' }],
      consent: {
        givenOn: '2026-12-01',
        basis: 'EMPLOYMENT_CONTRACT',
        documentRef: 'Договор № 15',
      },
      version: 1,
    });
    expect(
      await t.prisma.user.count({ where: { fullName: NEW_EMPLOYEE.fullName } }),
    ).toBe(0);
    expect(
      await t.prisma.auditLog.count({
        where: {
          entityType: 'Employee',
          entityId: employee.id,
          action: 'CREATE',
        },
      }),
    ).toBe(1);
  });

  it('фильтрует квалификации по уровню той же специализации', async () => {
    const qualifications = [
      { name: 'SMM', level: 'MIDDLE' },
      { name: 'Дизайнер', level: 'SENIOR' },
    ];
    const directionIds = [t.directions.ADWAVE, t.directions.QAITADAN];
    const created = dataOf<EmployeeView>(
      await post({
        ...NEW_EMPLOYEE,
        category: 'FREELANCER',
        directionIds,
        specializations: qualifications,
      }).expect(201),
    );
    expect(created).toMatchObject({
      account: null,
      specializations: qualifications.map(
        (entry) => expect.objectContaining(entry) as unknown,
      ),
    });
    const smm = await t.prisma.specialization.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    const query = `specializationId=${smm.id}&directionId=${t.directions.QAITADAN}`;
    expect((await list(`${query}&level=MIDDLE`)).map(({ id }) => id)).toContain(
      created.id,
    );
    expect(
      (await list(`${query}&level=SENIOR`)).map(({ id }) => id),
    ).not.toContain(created.id);

    const restricted = await t.prisma.specialization.create({
      data: {
        name: 'Только Adwave',
        directions: { create: { directionId: t.directions.ADWAVE } },
      },
    });
    const rejected = await patch(created.id, {
      version: 1,
      directionIds: [t.directions.QAITADAN],
      specializations: [{ name: restricted.name, level: 'JUNIOR' }],
    }).expect(422);
    expect(errorOf(rejected).code).toBe(
      'EMPLOYEE_SPECIALIZATION_DIRECTION_INVALID',
    );
  });

  it('список отдаётся страницами, фильтрует по категории, статусу и менеджеру', async () => {
    const manager = await createUser(t.prisma);
    const own = { managerUserId: manager.id };
    const staff = await createEmployee(t.prisma, { ...own, fullName: 'А' });
    const external = await createEmployee(t.prisma, {
      ...own,
      fullName: 'Б',
      category: 'FREELANCER',
    });
    await createEmployee(t.prisma, { ...own, isActive: false });
    const ids = async (query: string) =>
      (await list(`managerUserId=${manager.id}&${query}`)).map(({ id }) => id);

    expect(await ids('')).toEqual([staff.id, external.id]);
    expect(await ids('limit=1&page=2')).toEqual([external.id]);
    expect(await ids('category=STAFF')).toEqual([staff.id]);
    expect(await ids('status=all')).toHaveLength(3);
  });

  it('фильтр по направлению показывает и тех, у кого направлений нет', async () => {
    const worksIn = (directionId: string) => ({
      directions: { create: { directionId } },
    });
    const manager = await createUser(t.prisma);
    const own = { managerUserId: manager.id };
    const adwave = await createEmployee(t.prisma, {
      ...own,
      fullName: 'А',
      ...worksIn(t.directions.ADWAVE),
    });
    await createEmployee(t.prisma, {
      ...own,
      ...worksIn(t.directions.QAITADAN),
    });
    const anywhere = await createEmployee(t.prisma, { ...own, fullName: 'Б' });

    const found = await list(
      `managerUserId=${manager.id}&directionId=${t.directions.ADWAVE}`,
    );

    expect(found.map(({ id }) => id)).toEqual([adwave.id, anywhere.id]);
  });

  it('направления сотрудника не дают доступа его учётной записи', async () => {
    const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
    await t.prisma.userRoleDirection.deleteMany({
      where: { userId: lead.user.id, directionId: t.directions.QAITADAN },
    });
    await createEmployee(t.prisma, {
      userId: lead.user.id,
      directions: { create: { directionId: t.directions.QAITADAN } },
    });

    const me = dataOf<{ grants: { directionIds: string[] | null }[] }>(
      await as(lead).get('/auth/me').expect(200),
    );

    expect(
      me.grants.flatMap(({ directionIds }) => directionIds ?? []),
    ).not.toContain(t.directions.QAITADAN);
  });

  it('изменение карточки есть в журнале, без имени менеджера', async () => {
    const manager = await createUser(t.prisma);
    const employee = await createEmployee(t.prisma, { email: 'old@agency.kz' });

    await patch(employee.id, {
      email: null,
      managerUserId: manager.id,
      specializations: ['Дизайнер', 'SMM'],
      directionIds: [t.directions.QAITADAN, t.directions.ADWAVE],
      version: 1,
    }).expect(200);
    // Тот же набор в другом порядке — не изменение
    await patch(employee.id, {
      specializations: ['SMM', 'Дизайнер'],
      directionIds: [t.directions.ADWAVE, t.directions.QAITADAN],
      version: 2,
    }).expect(200);

    const specializations = await t.prisma.specialization.findMany({
      where: { code: { in: ['SMM', 'DESIGNER'] } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
    expect(specializations).toHaveLength(2);
    const changes = await auditChanges(t, 'Employee', employee.id);
    expect(changes).toEqual([
      {
        email: { from: 'old@agency.kz', to: null },
        managerUserId: { from: null, to: manager.id },
        specializations: {
          from: [],
          to: specializations.map((entry) => ({ ...entry, level: null })),
        },
        directions: { from: [], to: ['ADWAVE', 'QAITADAN'] },
      },
    ]);
  });

  it('из двух одновременных правок сохраняется одна, вторая получает 409 (DATA-5)', async () => {
    const employee = await createEmployee(t.prisma, {
      isProjectPerformer: false,
    });

    const responses = await Promise.all(
      ['Первая', 'Вторая'].map((position) =>
        patch(employee.id, { position, version: 1 }),
      ),
    );

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await auditChanges(t, 'Employee', employee.id)).toHaveLength(1);
  });

  it('неверные поля — 400, а не 500 (ARCH-10)', async () => {
    const employee = await createEmployee(t.prisma);

    for (const change of [
      { fullName: null },
      { category: null },
      { specializations: null },
      { specializations: ['  '] },
      { specializations: [null] },
      { directionIds: null },
      { directionIds: [t.directions.ADWAVE, t.directions.ADWAVE] },
      { email: 'не email' },
      { notes: 'я'.repeat(2001) },
      { consent: 'да' },
      { consent: {} },
      { consent: { givenOn: '2026-12-01' } },
      { consent: { givenOn: '2026-13-01', basis: 'WRITTEN' } },
      { baseRate: '1' },
      { userId: ops.user.id },
      { anonymizedAt: null },
    ]) {
      const { status } = await patch(employee.id, { ...change, version: 1 });
      expect([change, status]).toEqual([change, 400]);
    }
  });

  it('выбрать можно только действующие записи, прежние остаются и после архива', async () => {
    const inactive = await createUser(t.prisma, { isActive: false });
    const archived = await t.prisma.specialization.create({
      data: { name: 'Архивная', isActive: false },
    });
    const employee = await createEmployee(t.prisma, {
      directions: { create: { directionId: t.directions.QAITADAN } },
      managerUserId: inactive.id,
      specializations: { create: { specializationId: archived.id } },
    });
    const other = await createEmployee(t.prisma);
    const links = {
      managerUserId: inactive.id,
      specializations: ['архивная', 'SMM'],
    };

    await patch(employee.id, { ...links, version: 1 }).expect(200);
    for (const [change, code] of [
      [{ managerUserId: inactive.id }, 'USER_NOT_AVAILABLE'],
      [{ managerUserId: ANY_ID }, 'USER_NOT_AVAILABLE'],
      [{ specializations: ['Архивная'] }, 'SPECIALIZATION_NOT_AVAILABLE'],
      [{ directionIds: [ANY_ID] }, 'DIRECTION_NOT_AVAILABLE'],
    ] as const) {
      const response = await patch(other.id, { ...change, version: 1 });
      expect([response.status, errorOf(response).code]).toEqual([422, code]);
    }
  });

  it('организация может быть только внешним исполнителем', async () => {
    const organization = {
      ...NEW_EMPLOYEE,
      isOrganization: true,
      directionIds: [t.directions.ADWAVE],
    };

    const rejected = await post(organization).expect(422);
    const created = await post({
      ...organization,
      category: 'FREELANCER',
    }).expect(201);

    expect(errorOf(rejected).code).toBe('ORGANIZATION_MUST_BE_EXTERNAL');
    const { id } = dataOf<EmployeeView>(created);
    await patch(id, { category: 'STAFF', version: 1 }).expect(422);
  });

  it('отметку о согласии можно убрать', async () => {
    const employee = await createEmployee(t.prisma, {
      isProjectPerformer: false,
      consentGivenOn: new Date('2026-12-01'),
      consentBasis: 'WRITTEN',
      consentDocumentRef: 'Скан',
    });

    const response = await patch(employee.id, {
      consent: null,
      version: 1,
    }).expect(200);

    expect(dataOf<EmployeeView>(response).consent).toBeNull();
  });

  it.each(
    Object.values(Role).filter((role) => role !== Role.OPERATIONS_DIRECTOR),
  )('%s не может создавать и менять сотрудников', async (role) => {
    const session = await loginAs(t.server, t.prisma, role);
    const employee = await createEmployee(t.prisma);

    await post(NEW_EMPLOYEE, session).expect(403);
    await patch(
      employee.id,
      { position: 'Другая', version: 1 },
      session,
    ).expect(403);
    await as(session).post(`/employees/${employee.id}/archive`).expect(403);

    expect(
      await t.prisma.employee.findUniqueOrThrow({
        where: { id: employee.id },
      }),
    ).toEqual(employee);
  });
});
