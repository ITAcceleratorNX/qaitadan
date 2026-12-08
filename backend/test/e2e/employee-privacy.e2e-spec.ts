import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import {
  createEmployee,
  createPaymentTerm,
  createService,
  createUser,
} from '../support/factories';
import {
  type ApiClient,
  type AuthSession,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

const REASON = { reason: 'Заявление от 01.12.2026, № 4' };
const ANY_ID = '00000000-0000-4000-8000-000000000000';

/** Значения, которых после обезличивания не должно быть нигде в базе. */
const PERSONAL = {
  fullName: 'Секретова Айгуль',
  email: 'secret-person@agency.kz',
  phone: '+7 701 555 44 33',
  notes: 'Секретная заметка',
  documentRef: 'Договор Секретовой № 15',
};

describe('Обезличивание сотрудника (e2e, §12.4)', () => {
  let t: TestApp;
  let session: AuthSession;
  let ops: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    session = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    ops = clientFor(t.server, session);
  });

  afterAll(async () => {
    await t.close();
  });

  const anonymize = (id: string, client = ops) =>
    client.post(`/employees/${id}/anonymize`, REASON);

  /** Карточка, в истории которой были и прежние, и новые персональные данные. */
  async function createWithHistory() {
    const { documentRef, ...fields } = PERSONAL;
    const created = await ops
      .post('/employees', {
        ...fields,
        fullName: `${PERSONAL.fullName} (прежняя)`,
        category: 'STAFF',
        position: 'Дизайнер',
        directionIds: [t.directions.QAITADAN],
        specializations: ['Дизайнер'],
        consent: { givenOn: '2026-01-01', basis: 'WRITTEN', documentRef },
      })
      .expect(201);
    const { id } = dataOf<{ id: string }>(created);
    await ops
      .patch(`/employees/${id}`, { fullName: PERSONAL.fullName, version: 1 })
      .expect(200);
    const user = await createUser(t.prisma);
    await ops
      .put(`/employees/${id}/account`, { userId: user.id, version: 2 })
      .expect(200);
    const service = await createService(t.prisma);
    await ops
      .patch(`/catalog/services/${service.id}`, {
        responsibleEmployeeId: id,
        version: 1,
      })
      .expect(200);
    const archivist = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR, Role.ADMIN),
    );
    await archivist.post(`/employees/${id}/archive`).expect(200);
    return { id, userId: user.id };
  }

  const auditOf = (entityType: string, entityId: string) =>
    t.prisma.auditLog.findMany({
      where: { entityType, entityId },
      orderBy: { id: 'asc' },
    });

  it('стирает персональные данные в карточке и во всём журнале', async () => {
    const { id } = await createWithHistory();

    await anonymize(id).expect(200);

    const everything = JSON.stringify({
      employees: await t.prisma.employee.findMany(),
      audit: (await t.prisma.auditLog.findMany()).map(
        ({ changes, reason }) => ({ changes, reason }),
      ),
    });
    for (const value of ['Секретова', ...Object.values(PERSONAL)]) {
      expect(everything).not.toContain(value);
    }
  });

  it('события и остальные значения остаются, само обезличивание тоже в журнале', async () => {
    const { id } = await createWithHistory();
    const before = await auditOf('Employee', id);

    await anonymize(id).expect(200);

    const after = await auditOf('Employee', id);
    const erased = { from: '[ERASED]', to: '[ERASED]' };
    expect(after).toHaveLength(before.length + 1);
    expect(after.map(({ id: eventId }) => eventId).slice(0, -1)).toEqual(
      before.map(({ id: eventId }) => eventId),
    );
    expect(after[0]?.changes).toMatchObject({
      fullName: erased,
      email: erased,
      phone: erased,
      notes: erased,
      consentDocumentRef: erased,
      position: { from: null, to: 'Дизайнер' },
      consentGivenOn: { from: null, to: '2026-01-01' },
    });
    expect(after[1]?.changes).toEqual({ fullName: erased });
    expect(after[2]?.changes).toEqual({
      isActive: { from: true, to: false },
    });
    expect(after[3]).toMatchObject({
      action: 'UPDATE',
      actorUserId: session.user.id,
      reason: REASON.reason,
      changes: {
        anonymizedAt: { from: null, to: expect.any(String) as string },
      },
    });
  });

  it('убирает связь с учётной записью, в том числе из журнала доступов', async () => {
    const { id, userId } = await createWithHistory();
    const other = await createUser(t.prisma);
    const otherEmployee = await createEmployee(t.prisma);
    await ops
      .put(`/employees/${otherEmployee.id}/account`, {
        userId: other.id,
        version: 1,
      })
      .expect(200);

    await anonymize(id).expect(200);

    const [entry] = await auditOf('User', userId);
    expect(entry?.changes).toEqual({
      employeeId: { from: '[ERASED]', to: '[ERASED]' },
    });
    const [otherEntry] = await auditOf('User', other.id);
    expect(otherEntry?.changes).toEqual({
      employeeId: { from: null, to: otherEmployee.id },
    });
    expect(
      await t.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { employee: true },
      }),
    ).toEqual({ employee: null });
  });

  it('условия оплаты и отметка о согласии остаются, имя заменено', async () => {
    const employee = await createEmployee(t.prisma, {
      isActive: false,
      consentGivenOn: new Date('2026-01-01'),
      consentBasis: 'WRITTEN',
    });
    const term = await createPaymentTerm(t.prisma, employee.id);

    const response = await anonymize(employee.id).expect(200);

    expect(dataOf<object>(response)).toMatchObject({
      fullName: `Обезличенный сотрудник ${employee.id.slice(0, 8)}`,
      email: null,
      phone: null,
      notes: null,
      account: null,
      consent: { givenOn: '2026-01-01', basis: 'WRITTEN', documentRef: null },
      isActive: false,
      anonymizedAt: expect.any(String) as string,
    });
    expect(
      await t.prisma.paymentTerm.findUniqueOrThrow({ where: { id: term.id } }),
    ).toEqual(term);
    expect(
      await t.prisma.employee.findUniqueOrThrow({
        where: { id: employee.id },
        select: { anonymizedById: true },
      }),
    ).toEqual({ anonymizedById: session.user.id });
  });

  it('обезличенную карточку нельзя ни изменить, ни восстановить', async () => {
    const employee = await createEmployee(t.prisma, { isActive: false });
    const term = await createPaymentTerm(t.prisma, employee.id);
    const user = await createUser(t.prisma);
    await anonymize(employee.id).expect(200);
    const card = `/employees/${employee.id}`;

    for (const response of [
      await ops.patch(card, { fullName: 'Снова имя', version: 2 }),
      await ops.post(`${card}/restore`),
      await ops.put(`${card}/account`, { userId: user.id, version: 2 }),
      await anonymize(employee.id),
      await ops.post(`${card}/payment-terms`, {
        scheme: 'MANUAL',
        comment: 'Имя в комментарии',
        reason: 'Проверка обезличивания',
        validFrom: '2026-12-01',
      }),
      await ops.post(`${card}/payment-terms/${term.id}/versions`, {
        scheme: 'FIXED',
        fixedAmount: '250000',
        reason: 'Проверка обезличивания',
        validFrom: '2026-12-01',
      }),
    ]) {
      expect([response.status, errorOf(response).code]).toEqual([
        422,
        'EMPLOYEE_ANONYMIZED',
      ]);
    }
  });

  it('действующего сотрудника обезличить нельзя', async () => {
    const employee = await createEmployee(t.prisma);

    const response = await anonymize(employee.id).expect(422);

    expect(errorOf(response).code).toBe('EMPLOYEE_ACTIVE');
    expect(
      await t.prisma.employee.findUniqueOrThrow({ where: { id: employee.id } }),
    ).toEqual(employee);
  });

  it('основание обязательно', async () => {
    const { id } = await createEmployee(t.prisma, { isActive: false });

    for (const body of [{}, { reason: '    да   ' }, { reason: null }]) {
      await ops.post(`/employees/${id}/anonymize`, body).expect(400);
    }
    await anonymize(ANY_ID).expect(404);
  });

  it.each(Object.values(Role))(
    'обезличивают только CEO и опер. директор: %s',
    async (role) => {
      const { id } = await createEmployee(t.prisma, { isActive: false });
      const client = clientFor(
        t.server,
        await loginAs(t.server, t.prisma, role),
      );
      const allowed: readonly Role[] = [Role.CEO, Role.OPERATIONS_DIRECTOR];

      await anonymize(id, client).expect(allowed.includes(role) ? 200 : 403);
    },
  );
});
