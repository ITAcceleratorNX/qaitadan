import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { createEmployee, createUser } from '../support/factories';
import { type AuthSession, clientFor, dataOf, loginAs } from '../support/http';

interface EmployeeView {
  id: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  consent: object | null;
  account: object | null;
  managerUser: unknown;
}

describe('Сотрудники: кто какие поля видит (e2e, §6.2 плана)', () => {
  let t: TestApp;
  let ops: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
  });

  afterAll(async () => {
    await t.close();
  });

  async function list(session: AuthSession, query = 'status=all&limit=100') {
    const response = await clientFor(t.server, session)
      .get(`/employees?${query}`)
      .expect(200);
    return dataOf<{ items: EmployeeView[] }>(response).items;
  }

  const readOne = async (session: AuthSession, id: string) =>
    dataOf<EmployeeView>(
      await clientFor(t.server, session).get(`/employees/${id}`).expect(200),
    );

  /** Карточка и строка списка должны скрывать одно и то же. */
  async function expectFields(
    session: AuthSession,
    id: string,
    expected: Partial<EmployeeView>,
  ) {
    const row = (await list(session)).find((employee) => employee.id === id);
    expect(await readOne(session, id)).toMatchObject(expected);
    expect(row).toMatchObject(expected);
  }

  /** МОП и юрист закрыты: для них весь раздел отвечает 403. */
  const ROLES = Object.values(Role).filter(
    (role) => role !== Role.SALES && role !== Role.LAWYER,
  );
  const MANAGEMENT: readonly Role[] = [Role.CEO, Role.OPERATIONS_DIRECTOR];

  const CONTACTS = { email: 'aigul@agency.kz', phone: '+7 700 111 22 33' };
  const NO_CONTACTS = { email: null, phone: null };
  const NOTES = { notes: 'Испытательный срок до марта' };
  const CONSENT = { givenOn: '2026-12-01', basis: 'WRITTEN' };
  const NO_NOTES = { notes: null, consent: null, account: null };

  it.each(ROLES)(
    'контакты, заметки, согласие и учётную запись любого сотрудника видят только CEO и опер. директор: %s',
    async (role) => {
      const session = await loginAs(t.server, t.prisma, role);
      const { id, fullName } = await createUser(t.prisma);
      const employee = await createEmployee(t.prisma, {
        ...CONTACTS,
        ...NOTES,
        consentGivenOn: new Date(CONSENT.givenOn),
        consentBasis: 'WRITTEN',
        userId: id,
      });

      await expectFields(
        session,
        employee.id,
        MANAGEMENT.includes(role)
          ? {
              ...CONTACTS,
              ...NOTES,
              consent: CONSENT,
              account: { id, fullName },
            }
          : { ...NO_CONTACTS, ...NO_NOTES },
      );
    },
  );

  it('тимлид видит контакты своей команды, но не заметки и не чужую команду', async () => {
    const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
    const otherLead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
    const own = await createEmployee(t.prisma, {
      ...CONTACTS,
      ...NOTES,
      managerUserId: lead.user.id,
    });

    await expectFields(lead, own.id, { ...CONTACTS, ...NO_NOTES });
    await expectFields(otherLead, own.id, NO_CONTACTS);
  });

  it('без роли тимлида ответственный менеджер контактов не видит', async () => {
    const manager = await loginAs(t.server, t.prisma, Role.PERFORMER);
    const employee = await createEmployee(t.prisma, {
      ...CONTACTS,
      managerUserId: manager.user.id,
    });

    await expectFields(manager, employee.id, NO_CONTACTS);
  });

  it('скрытый email нельзя подобрать поиском, видимый — можно найти', async () => {
    const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
    const admin = await loginAs(t.server, t.prisma, Role.ADMIN);
    const own = await createEmployee(t.prisma, {
      email: 'needle-own@agency.kz',
      managerUserId: lead.user.id,
    });
    const other = await createEmployee(t.prisma, {
      email: 'needle-other@agency.kz',
    });
    const search = async (session: AuthSession) =>
      (await list(session, 'q=NEEDLE')).map(({ id }) => id).sort();

    expect(await search(admin)).toEqual([]);
    expect(await search(lead)).toEqual([own.id]);
    expect(await search(ops)).toEqual([own.id, other.id].sort());
  });

  it('поиск по ФИО и должности работает для всех, даже если email скрыт', async () => {
    const admin = await loginAs(t.server, t.prisma, Role.ADMIN);
    const employee = await createEmployee(t.prisma, {
      fullName: 'Уникальная Фамилия',
      position: 'Редкая должность',
    });

    for (const q of ['уникальная', 'редкая']) {
      const found = await list(admin, `q=${encodeURIComponent(q)}`);
      expect(found.map(({ id }) => id)).toEqual([employee.id]);
    }
  });

  it('у ответственного менеджера видно только имя', async () => {
    const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
    const employee = await createEmployee(t.prisma, {
      managerUserId: lead.user.id,
    });
    const managerUser = { id: lead.user.id, fullName: lead.user.fullName };

    for (const session of [ops, lead]) {
      expect((await readOne(session, employee.id)).managerUser).toEqual(
        managerUser,
      );
    }
  });

  it('ставок и условий оплаты в карточке и списке нет ни у кого', async () => {
    const employee = await createEmployee(t.prisma);

    const row = (await list(ops)).find(({ id }) => id === employee.id);

    for (const view of [row, await readOne(ops, employee.id)]) {
      expect(Object.keys(view ?? {}).join()).not.toMatch(/rate|amount|terms/i);
    }
  });
});
