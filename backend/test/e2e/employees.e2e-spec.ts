import { Role } from '@prisma/client';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { createEmployee } from '../support/factories';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface EmployeeView {
  id: string;
  fullName: string;
  category: string;
  baseRate: string | null;
  rateUnit: string | null;
  specializations: { name: string }[];
}

describe('Employees (e2e)', () => {
  let t: TestApp;
  let ops: AuthSession;
  let sales: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    sales = await loginAs(t.server, t.prisma, Role.SALES);
  });

  afterAll(async () => {
    await t.close();
  });

  it('создаёт сотрудника без аккаунта CRM; специализации создаются по имени', async () => {
    const response = await request(t.server)
      .post(`${API}/employees`)
      .set(ops.auth)
      .send({
        fullName: 'Айгуль Тестова',
        category: 'FREELANCER',
        specializations: ['SMM', ' smm-контент ', 'SMM'],
        baseRate: 180000,
        rateUnit: 'проект',
      })
      .expect(201);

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

    const response = await request(t.server)
      .get(`${API}/employees?category=STAFF`)
      .set(ops.auth)
      .expect(200);

    const ids = dataOf<{ items: EmployeeView[] }>(response).items.map(
      (e) => e.id,
    );
    expect(ids).toContain(staff.id);
    expect(ids).not.toContain(archived.id);
  });

  it('продажник не может создавать сотрудников', async () => {
    await request(t.server)
      .post(`${API}/employees`)
      .set(sales.auth)
      .send({
        fullName: 'X',
        category: 'STAFF',
        specializations: ['SMM'],
        baseRate: 1,
        rateUnit: 'месяц',
      })
      .expect(403);
  });

  describe('ставки (SEC-2)', () => {
    const readOne = async (session: AuthSession, id: string) =>
      dataOf<EmployeeView>(
        await request(t.server)
          .get(`${API}/employees/${id}`)
          .set(session.auth)
          .expect(200),
      );

    async function readFromList(session: AuthSession, id: string) {
      const response = await request(t.server)
        .get(`${API}/employees?status=all`)
        .set(session.auth)
        .expect(200);
      return dataOf<{ items: EmployeeView[] }>(response).items.find(
        (e) => e.id === id,
      );
    }

    const HIDDEN = { baseRate: null, rateUnit: null };
    const VISIBLE = { baseRate: '250000', rateUnit: 'месяц' };
    const canSeeAllRates: readonly Role[] = [
      Role.CEO,
      Role.OPERATIONS_DIRECTOR,
    ];

    it.each(Object.values(Role))(
      'чужую ставку видят только CEO и опер. директор: %s',
      async (role) => {
        const employee = await createEmployee(t.prisma);
        const session = await loginAs(t.server, t.prisma, role);
        const expected = canSeeAllRates.includes(role) ? VISIBLE : HIDDEN;

        expect(await readOne(session, employee.id)).toMatchObject(expected);
        expect(await readFromList(session, employee.id)).toMatchObject(
          expected,
        );
      },
    );

    it('исполнитель видит свою ставку, но не чужую', async () => {
      const performer = await loginAs(t.server, t.prisma, Role.PERFORMER);
      const own = await createEmployee(t.prisma, {
        userId: performer.user.id,
      });
      const other = await createEmployee(t.prisma);

      expect(await readOne(performer, own.id)).toMatchObject(VISIBLE);
      expect(await readOne(performer, other.id)).toMatchObject(HIDDEN);
    });

    it('архивный сотрудник не даёт доступа к своей ставке', async () => {
      const performer = await loginAs(t.server, t.prisma, Role.PERFORMER);
      const own = await createEmployee(t.prisma, {
        userId: performer.user.id,
        isActive: false,
      });

      expect(await readOne(performer, own.id)).toMatchObject(HIDDEN);
    });

    it('администратор создаёт и меняет сотрудника, но не видит и не трогает ставку', async () => {
      const admin = await loginAs(t.server, t.prisma, Role.ADMIN);
      const employee = await createEmployee(t.prisma);

      const updated = await request(t.server)
        .patch(`${API}/employees/${employee.id}`)
        .set(admin.auth)
        .send({ position: 'Дизайнер' })
        .expect(200);
      const created = await request(t.server)
        .post(`${API}/employees`)
        .set(admin.auth)
        .send({
          fullName: 'Без Ставки',
          category: 'STAFF',
          specializations: ['SMM'],
        })
        .expect(201);

      expect(dataOf<EmployeeView>(updated)).toMatchObject(HIDDEN);
      expect(dataOf<EmployeeView>(created)).toMatchObject(HIDDEN);
      const stored = await t.prisma.employee.findUniqueOrThrow({
        where: { id: employee.id },
      });
      expect(stored.position).toBe('Дизайнер');
      expect(stored.baseRate.toFixed(2)).toBe('250000.00');
    });

    it.each([{ baseRate: 1 }, { rateUnit: 'проект' }, { baseRate: null }])(
      'администратор не может изменить ставку: %j',
      async (change) => {
        const admin = await loginAs(t.server, t.prisma, Role.ADMIN);
        const employee = await createEmployee(t.prisma);

        const response = await request(t.server)
          .patch(`${API}/employees/${employee.id}`)
          .set(admin.auth)
          .send(change)
          .expect(403);

        expect(errorOf(response).code).toBe('COMPENSATION_WRITE_FORBIDDEN');
        expect(
          await t.prisma.employee.findUniqueOrThrow({
            where: { id: employee.id },
          }),
        ).toEqual(employee);
      },
    );

    it('администратор со второй ролью CEO может менять ставку (решение ПМ)', async () => {
      const session = await loginAs(t.server, t.prisma, Role.ADMIN, Role.CEO);
      const employee = await createEmployee(t.prisma);

      const response = await request(t.server)
        .patch(`${API}/employees/${employee.id}`)
        .set(session.auth)
        .send({ baseRate: 300000 })
        .expect(200);

      expect(dataOf<EmployeeView>(response).baseRate).toBe('300000');
    });

    it('null в ставке при создании — ошибка проверки, а не 500', async () => {
      await request(t.server)
        .post(`${API}/employees`)
        .set(ops.auth)
        .send({
          fullName: 'Ставка Null',
          category: 'STAFF',
          specializations: ['SMM'],
          baseRate: null,
        })
        .expect(400);
    });
  });
});
