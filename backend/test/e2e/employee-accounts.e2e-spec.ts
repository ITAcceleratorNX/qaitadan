import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import {
  createEmployee,
  createPaymentTerm,
  createUser,
} from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface EmployeeView {
  account: { id: string; fullName: string } | null;
  version: number;
}

const ANY_ID = '00000000-0000-4000-8000-000000000000';

describe('Связь карточки сотрудника с учётной записью (e2e, SEC-15, №29)', () => {
  let t: TestApp;
  let ops: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  const link = (
    id: string,
    userId: string | null,
    { client = ops, version = 1 } = {},
  ) => client.put(`/employees/${id}/account`, { userId, version });

  it.each(Object.values(Role).filter((r) => r !== Role.OPERATIONS_DIRECTOR))(
    '%s не может связать учётную запись с карточкой',
    async (role) => {
      const session = await loginAs(t.server, t.prisma, role);
      const employee = await createEmployee(t.prisma);

      await link(employee.id, session.user.id, {
        client: clientFor(t.server, session),
      }).expect(403);

      expect(
        await t.prisma.employee.findUniqueOrThrow({
          where: { id: employee.id },
        }),
      ).toEqual(employee);
    },
  );

  it('администратор, который ещё и CEO, тоже не может', async () => {
    const session = await loginAs(t.server, t.prisma, Role.ADMIN, Role.CEO);
    const { id } = await createEmployee(t.prisma);

    await link(id, session.user.id, {
      client: clientFor(t.server, session),
    }).expect(403);
  });

  it('связь сразу открывает РОП его ставку, а без связи она снова закрыта', async () => {
    const head = await loginAs(t.server, t.prisma, Role.SALES_HEAD);
    const client = clientFor(t.server, head);
    const { id } = await createEmployee(t.prisma);
    await createPaymentTerm(t.prisma, id);
    const terms = `/employees/${id}/payment-terms`;
    await client.get(terms).expect(404);

    const linked = await link(id, head.user.id).expect(200);

    expect(dataOf<EmployeeView>(linked)).toMatchObject({
      account: { id: head.user.id, fullName: head.user.fullName },
      version: 2,
    });
    await client.get(terms).expect(200);

    await link(id, null, { version: 2 }).expect(200);
    await client.get(terms).expect(404);
  });

  it('каждое изменение связи пишется у пользователя, повтор — нет', async () => {
    const first = await createUser(t.prisma);
    const second = await createUser(t.prisma);
    const { id } = await createEmployee(t.prisma);

    await link(id, first.id).expect(200);
    await link(id, first.id, { version: 2 }).expect(200);
    await link(id, second.id, { version: 3 }).expect(200);

    const linked = { employeeId: { from: null, to: id } };
    expect(await auditChanges(t, 'User', first.id)).toEqual([
      linked,
      { employeeId: { from: id, to: null } },
    ]);
    expect(await auditChanges(t, 'User', second.id)).toEqual([linked]);
    // Иначе связь осталась бы в истории карточки после обезличивания
    expect(await auditChanges(t, 'Employee', id)).toEqual([]);
  });

  it('у внешнего исполнителя учётной записи быть не может', async () => {
    const user = await createUser(t.prisma);
    const external = await createEmployee(t.prisma, { category: 'FREELANCER' });
    const staff = await createEmployee(t.prisma, {
      userId: user.id,
      isProjectPerformer: false,
    });
    const free = await createUser(t.prisma);

    const responses = [
      await link(external.id, free.id),
      // Связанный сотрудник не может стать внешним
      await ops.patch(`/employees/${staff.id}`, {
        category: 'FREELANCER',
        version: 1,
      }),
    ];

    for (const response of responses) {
      expect([response.status, errorOf(response).code]).toEqual([
        422,
        'EXTERNAL_EMPLOYEE_ACCOUNT_FORBIDDEN',
      ]);
    }
  });

  it('учётная запись — только действующая и только у одного сотрудника', async () => {
    const taken = await createUser(t.prisma);
    await createEmployee(t.prisma, { userId: taken.id });
    const inactive = await createUser(t.prisma, { isActive: false });
    const { id } = await createEmployee(t.prisma);

    for (const [userId, status, code] of [
      [taken.id, 409, 'ACCOUNT_ALREADY_LINKED'],
      [inactive.id, 422, 'USER_NOT_AVAILABLE'],
      [ANY_ID, 422, 'USER_NOT_AVAILABLE'],
    ] as const) {
      const response = await link(id, userId);
      expect([response.status, errorOf(response).code]).toEqual([status, code]);
    }
    expect(await auditChanges(t, 'User', taken.id)).toEqual([]);
  });

  it('нужны version и явный userId', async () => {
    const user = await createUser(t.prisma);
    const { id } = await createEmployee(t.prisma);
    const path = `/employees/${id}/account`;

    await ops.put(path, { userId: user.id }).expect(400);
    await ops.put(path, { version: 1 }).expect(400);
    await link(id, user.id, { version: 2 }).expect(409);
    await link(ANY_ID, user.id).expect(404);
  });
});
