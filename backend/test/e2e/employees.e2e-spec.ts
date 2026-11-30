import { Role } from '@prisma/client';
import request from 'supertest';
import { P } from '../../src/access/policy';
import { EmployeesService } from '../../src/modules/directory/application/employees.service';
import { accessFor } from '../support/access';
import { type TestApp, createTestApp } from '../support/app';
import { createEmployee } from '../support/factories';
import { API, type AuthSession, dataOf, loginAs } from '../support/http';

interface EmployeeView {
  id: string;
  fullName: string;
  category: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  baseRate: string | null;
  rateUnit: string | null;
  managerUser: unknown;
  specializations: { name: string }[];
}

describe('Employees (e2e)', () => {
  let t: TestApp;
  let ops: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
  });

  afterAll(async () => {
    await t.close();
  });

  const post = (body: object, session = ops) =>
    request(t.server).post(`${API}/employees`).set(session.auth).send(body);

  const patch = (id: string, body: object, session = ops) =>
    request(t.server)
      .patch(`${API}/employees/${id}`)
      .set(session.auth)
      .send(body);

  async function list(session: AuthSession, query = 'status=all') {
    const response = await request(t.server)
      .get(`${API}/employees?${query}`)
      .set(session.auth)
      .expect(200);
    return dataOf<{ items: EmployeeView[] }>(response).items;
  }

  const readOne = async (session: AuthSession, id: string) =>
    dataOf<EmployeeView>(
      await request(t.server)
        .get(`${API}/employees/${id}`)
        .set(session.auth)
        .expect(200),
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

  it('создаёт сотрудника без аккаунта CRM; специализации создаются по имени', async () => {
    const response = await post({
      fullName: 'Айгуль Тестова',
      category: 'FREELANCER',
      specializations: ['SMM', ' smm-контент ', 'SMM'],
      baseRate: 180000,
      rateUnit: 'проект',
    }).expect(201);

    const employee = dataOf<EmployeeView>(response);
    expect(employee.category).toBe('FREELANCER');
    expect(employee.specializations.map((s) => s.name).sort()).toEqual([
      'SMM',
      'smm-контент',
    ]);
    expect(
      await t.prisma.user.count({ where: { fullName: 'Айгуль Тестова' } }),
    ).toBe(0);
  });

  it('фильтрует по категории и статусу', async () => {
    const staff = await createEmployee(t.prisma, { category: 'STAFF' });
    const archived = await createEmployee(t.prisma, { isActive: false });

    const ids = (await list(ops, 'category=STAFF')).map(({ id }) => id);

    expect(ids).toContain(staff.id);
    expect(ids).not.toContain(archived.id);
  });

  it.each(ROLES.filter((role) => role !== Role.OPERATIONS_DIRECTOR))(
    '%s не может создавать и менять сотрудников',
    async (role) => {
      const session = await loginAs(t.server, t.prisma, role);
      const employee = await createEmployee(t.prisma);

      await post(
        { fullName: 'Новый', category: 'STAFF', specializations: ['SMM'] },
        session,
      ).expect(403);
      await patch(employee.id, { position: 'Другая' }, session).expect(403);

      expect(
        await t.prisma.employee.findUniqueOrThrow({
          where: { id: employee.id },
        }),
      ).toEqual(employee);
    },
  );

  describe('контакты и заметки (§6.2 плана)', () => {
    const CONTACTS = { email: 'aigul@agency.kz', phone: '+7 700 111 22 33' };
    const NO_CONTACTS = { email: null, phone: null };
    const NOTES = { notes: 'Испытательный срок до марта' };
    const NO_NOTES = { notes: null };

    it.each(ROLES)(
      'контакты и заметки любого сотрудника видят только CEO и опер. директор: %s',
      async (role) => {
        const session = await loginAs(t.server, t.prisma, role);
        const employee = await createEmployee(t.prisma, {
          ...CONTACTS,
          ...NOTES,
        });

        await expectFields(
          session,
          employee.id,
          MANAGEMENT.includes(role)
            ? { ...CONTACTS, ...NOTES }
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
  });

  describe('ставки (SEC-2)', () => {
    const HIDDEN = { baseRate: null, rateUnit: null };
    const VISIBLE = { baseRate: '250000', rateUnit: 'месяц' };

    it.each(ROLES)(
      'чужую ставку видят только CEO и опер. директор: %s',
      async (role) => {
        const employee = await createEmployee(t.prisma);
        const session = await loginAs(t.server, t.prisma, role);

        await expectFields(
          session,
          employee.id,
          MANAGEMENT.includes(role) ? VISIBLE : HIDDEN,
        );
      },
    );

    it.each(ROLES.filter((role) => !MANAGEMENT.includes(role)))(
      'свою ставку видит только РОП: %s',
      async (role) => {
        const session = await loginAs(t.server, t.prisma, role);
        const own = await createEmployee(t.prisma, {
          userId: session.user.id,
        });

        await expectFields(
          session,
          own.id,
          role === Role.SALES_HEAD ? VISIBLE : HIDDEN,
        );
      },
    );

    it('архивный сотрудник не даёт доступа к своей ставке', async () => {
      const head = await loginAs(t.server, t.prisma, Role.SALES_HEAD);
      const own = await createEmployee(t.prisma, {
        userId: head.user.id,
        isActive: false,
      });

      await expectFields(head, own.id, HIDDEN);
    });

    it('ставку меняет опер. директор, а CEO не может, даже если он ещё и администратор', async () => {
      const employee = await createEmployee(t.prisma);
      const both = await loginAs(t.server, t.prisma, Role.ADMIN, Role.CEO);

      await patch(employee.id, { baseRate: 1 }, both).expect(403);
      const response = await patch(employee.id, { baseRate: 300000 }).expect(
        200,
      );

      expect(dataOf<EmployeeView>(response).baseRate).toBe('300000');
    });

    /** Сейчас оба права есть только у опер. директора, поэтому контекст собран вручную. */
    it.each([{ baseRate: 1 }, { rateUnit: 'проект' }, { baseRate: null }])(
      'права менять карточку недостаточно, чтобы изменить ставку: %j',
      async (change) => {
        const employee = await createEmployee(t.prisma);
        const access = accessFor([]);
        jest
          .spyOn(access, 'can')
          .mockImplementation((permission) => permission === P.EMPLOYEES_WRITE);

        await expect(
          t.app
            .get(EmployeesService)
            .update(access, employee.id, change as { baseRate?: number }),
        ).rejects.toMatchObject({ code: 'COMPENSATION_WRITE_FORBIDDEN' });

        expect(
          await t.prisma.employee.findUniqueOrThrow({
            where: { id: employee.id },
          }),
        ).toEqual(employee);
      },
    );

    it('null в ставке при создании — ошибка проверки, а не 500', async () => {
      await post({
        fullName: 'Ставка Null',
        category: 'STAFF',
        specializations: ['SMM'],
        baseRate: null,
      }).expect(400);
    });
  });
});
