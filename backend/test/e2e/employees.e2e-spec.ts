import { Role } from '@prisma/client';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { createEmployee } from '../support/factories';
import { API, type AuthSession, dataOf, loginAs } from '../support/http';

interface EmployeeView {
  id: string;
  fullName: string;
  category: string;
  baseRate: string | null;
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

  // SEC-2: оклады видит любой авторизованный — исправляется в PR-1
  it.failing(
    'скрывает оклад от пользователя без права compensation.read',
    async () => {
      const employee = await createEmployee(t.prisma);

      const response = await request(t.server)
        .get(`${API}/employees/${employee.id}`)
        .set(sales.auth)
        .expect(200);

      expect(dataOf<EmployeeView>(response).baseRate).toBeNull();
    },
  );
});
