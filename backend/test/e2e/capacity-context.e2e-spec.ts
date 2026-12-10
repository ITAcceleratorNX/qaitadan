import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { createEmployee } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';
import { createRole, loginWithRole } from '../support/role-settings';

interface Norm {
  id: string;
  value: string | null;
  minValue: string | null;
  maxValue: string | null;
  comment: string | null;
  validFrom: string;
  validTo: string | null;
  context: string;
  isActive: boolean;
  createdById: string | null;
  createdByName: string | null;
}
interface Page {
  items: Norm[];
  meta: { total: number };
}
const start = '2020-01-01';

describe('ТЗ03-03: контекстные нормативы', () => {
  let t: TestApp;
  let ops: ApiClient;
  let unitId: string;
  let sequence = 0;
  beforeAll(async () => {
    t = await createTestApp();
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    unitId = (
      await t.prisma.workUnit.findUniqueOrThrow({ where: { code: 'REELS' } })
    ).id;
  });
  afterAll(async () => {
    await t.close();
  });
  const spec = async () =>
    (
      await t.prisma.specialization.create({
        data: { name: `Норматив ${++sequence}` },
      })
    ).id;
  const add = async (body: object) =>
    dataOf<Norm>(await ops.post('/capacity-norms', body).expect(201));

  it('поддерживает ориентир на проект, диапазон за период и только комментарий', async () => {
    const specializationId = await spec();
    const scope = {
      specializationId,
      metric: 'WORK_UNITS',
      workUnitId: unitId,
      validFrom: start,
    };
    const project = await add({
      ...scope,
      context: 'PROJECT',
      value: '60',
      level: 'JUNIOR',
    });
    const employee = await add({
      ...scope,
      context: 'EMPLOYEE',
      periodCount: 1,
      periodUnit: 'MONTH',
      minValue: '2',
      maxValue: '6',
    });
    const comment = await add({
      ...scope,
      workUnitId: null,
      context: 'PROJECT',
      comment: 'По сложности и правкам',
    });
    expect(project).toMatchObject({
      value: '60',
      minValue: null,
      maxValue: null,
      context: 'PROJECT',
    });
    expect(employee).toMatchObject({
      value: null,
      minValue: '2',
      maxValue: '6',
    });
    expect(comment).toMatchObject({
      value: null,
      minValue: null,
      maxValue: null,
      comment: 'По сложности и правкам',
    });
    expect(project.createdById).not.toBeNull();
    expect(project.createdByName).toEqual(expect.any(String));
    const list = dataOf<Page>(
      await ops
        .get(
          `/capacity-norms?specializationId=${specializationId}&context=PROJECT`,
        )
        .expect(200),
    );
    expect(list.meta.total).toBe(2);
  });

  it('отделяет общие нормативы от личных параметром kind', async () => {
    const specializationId = await spec();
    const employee = await createEmployee(t.prisma, {
      specializations: { create: { specializationId } },
    });
    const scope = {
      specializationId,
      metric: 'MAX_ACTIVE_PROJECTS',
      value: '3',
      validFrom: start,
    };
    const base = await add(scope);
    const personal = await add({ ...scope, employeeId: employee.id });
    const ids = async (kind: string) =>
      dataOf<{ items: Norm[] }>(
        await ops
          .get(
            `/capacity-norms?specializationId=${specializationId}&kind=${kind}`,
          )
          .expect(200),
      ).items.map(({ id }) => id);
    expect(await ids('BASE')).toEqual([base.id]);
    expect(await ids('PERSONAL')).toEqual([personal.id]);
    await ops.get('/capacity-norms?kind=OTHER').expect(400);
  });

  it('не утверждает неполный диапазон или объём сотрудника без периода, соблюдает точность единицы', async () => {
    const scope = {
      specializationId: await spec(),
      metric: 'WORK_UNITS',
      context: 'PROJECT',
      workUnitId: unitId,
      validFrom: start,
    };
    for (const values of [
      {},
      { comment: '  ' },
      { minValue: '1' },
      { minValue: '6', maxValue: '2' },
      { value: '3', minValue: '1', maxValue: '4' },
      { value: '3', context: 'EMPLOYEE' },
      { value: '3', periodCount: 1 },
      { value: '3', workUnitId: null },
    ]) {
      await ops.post('/capacity-norms', { ...scope, ...values }).expect(422);
    }
    const integer = await t.prisma.workUnit.create({
      data: {
        code: 'NORM_INTEGER',
        name: 'Целый норматив',
        quantityPrecision: 0,
      },
    });
    const response = await ops
      .post('/capacity-norms', {
        ...scope,
        workUnitId: integer.id,
        minValue: '1',
        maxValue: '2.5',
      })
      .expect(422);
    expect(errorOf(response).code).toBe('WORK_QUANTITY_PRECISION_INVALID');
    for (const values of [
      { value: '0' },
      { value: 1 },
      { value: '1.1234' },
      { value: '-1' },
      { value: '1', level: 'EXPERT' },
      { comment: 'Текст', validFrom: '2026-02-30' },
    ]) {
      await ops.post('/capacity-norms', { ...scope, ...values }).expect(400);
    }
  });

  it('сохраняет историю, версии по ID и границу даты, сериализует одновременные изменения', async () => {
    const scope = {
      specializationId: await spec(),
      metric: 'MAX_ACTIVE_PROJECTS',
      validFrom: start,
      value: '5',
    };
    const first = await add(scope);
    const responses = await Promise.all(
      ['7', '8'].map((value) =>
        ops.post(`/capacity-norms/${first.id}/versions`, {
          value,
          validFrom: '2021-01-01',
        }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const history = dataOf<Page>(
      await ops.get(`/capacity-norms/${first.id}/history`).expect(200),
    );
    expect(history.items).toHaveLength(2);
    expect(history.items.find((n) => n.id === first.id)?.validTo).toBe(
      '2020-12-31',
    );
    expect(
      dataOf<Norm>(await ops.get(`/capacity-norms/${first.id}`).expect(200))
        .value,
    ).toBe('5');
    const onDate = dataOf<Page>(
      await ops
        .get(
          `/capacity-norms?specializationId=${scope.specializationId}&date=2021-01-01`,
        )
        .expect(200),
    );
    expect(onDate.items).toHaveLength(1);
    expect(['7', '8']).toContain(onDate.items[0]?.value);
    await ops.post(`/capacity-norms/${first.id}/archive`).expect(200);
    expect(
      dataOf<Page>(
        await ops.get(
          `/capacity-norms?specializationId=${scope.specializationId}&date=2020-12-31`,
        ),
      ).items,
    ).toHaveLength(0);
    expect(
      dataOf<Norm>(await ops.get(`/capacity-norms/${first.id}`)).isActive,
    ).toBe(false);
    await ops.post(`/capacity-norms/${first.id}/restore`).expect(200);
    expect(
      dataOf<Page>(await ops.get(`/capacity-norms/${first.id}/history`)).items,
    ).toHaveLength(2);
  });

  it('уровень, направление, контекст и период задают разные области версий', async () => {
    const specializationId = await spec();
    const scope = {
      specializationId,
      metric: 'WORK_UNITS',
      workUnitId: unitId,
      context: 'PROJECT',
      value: '3',
      validFrom: start,
    };
    for (const change of [
      {},
      { level: 'JUNIOR' },
      { directionId: t.directions.ADWAVE },
      { context: 'EMPLOYEE', periodCount: 1, periodUnit: 'MONTH' },
      { periodCount: 1, periodUnit: 'WEEK' },
    ])
      await add({ ...scope, ...change });
    expect(
      dataOf<Page>(
        await ops.get(`/capacity-norms?specializationId=${specializationId}`),
      ).meta.total,
    ).toBe(5);
    await ops.post('/capacity-norms', scope).expect(409);
    const restricted = await t.prisma.specialization.create({
      data: {
        name: 'Направленная норма',
        directions: { create: { directionId: t.directions.ADWAVE } },
      },
    });
    await ops
      .post('/capacity-norms', { ...scope, specializationId: restricted.id })
      .expect(422);
    await add({
      ...scope,
      specializationId: restricted.id,
      directionId: t.directions.ADWAVE,
    });
  });

  it('выбирает личный норматив на дату по четырём ступеням и учитывает область сотрудника', async () => {
    const worker = await loginAs(t.server, t.prisma, Role.PERFORMER);
    const specializationId = await spec();
    const directionId = t.directions.QAITADAN;
    const employeeFields = {
      directions: { create: { directionId } },
      specializations: {
        create: { specializationId, level: 'MIDDLE' as const },
      },
    };
    const own = await createEmployee(t.prisma, {
      ...employeeFields,
      userId: worker.user.id,
    });
    const other = await createEmployee(t.prisma, employeeFields);
    const shape = {
      specializationId,
      context: 'PROJECT',
      metric: 'WORK_UNITS',
      workUnitId: unitId,
    };
    const resolve = async (employeeId: string, date: string, client = ops) =>
      dataOf<Norm | null>(
        await client
          .get(
            `/capacity-norms/applicable?${new URLSearchParams({
              ...shape,
              employeeId,
              directionId,
              date,
            })}`,
          )
          .expect(200),
      );
    const ownApi = clientFor(t.server, worker);
    const global = await add({
      ...shape,
      value: '10',
      validFrom: '2026-01-01',
    });
    const regional = await add({
      ...shape,
      directionId,
      value: '20',
      validFrom: '2026-02-01',
    });
    const personal = await add({
      ...shape,
      employeeId: own.id,
      value: '30',
      validFrom: '2026-03-01',
    });
    const personalRegional = await add({
      ...shape,
      employeeId: own.id,
      directionId,
      level: 'MIDDLE',
      value: '40',
      validFrom: '2026-04-01',
    });

    await add({
      ...shape,
      employeeId: own.id,
      directionId,
      level: 'SENIOR',
      value: '99',
      validFrom: '2026-04-01',
    });
    await add({
      projectRoleId: (
        await t.prisma.projectRole.findUniqueOrThrow({
          where: { code: 'TEAM_LEAD' },
        })
      ).id,
      context: 'PROJECT',
      metric: 'WORK_UNITS',
      workUnitId: unitId,
      employeeId: own.id,
      directionId,
      level: 'MIDDLE',
      value: '98',
      validFrom: '2026-01-01',
    });

    expect(await resolve(own.id, '2025-12-31')).toBeNull();
    for (const [date, expected] of [
      ['2026-01-31', global],
      ['2026-02-28', regional],
      ['2026-03-31', personal],
      ['2026-04-01', personalRegional],
    ] as const) {
      expect(await resolve(own.id, date)).toMatchObject({
        id: expected.id,
        value: expected.value,
      });
    }

    const newVersion = dataOf<Norm>(
      await ops
        .post(`/capacity-norms/${personalRegional.id}/versions`, {
          validFrom: '2026-05-01',
          comment: 'По сложности проекта',
        })
        .expect(201),
    );
    expect(await resolve(own.id, '2026-04-30', ownApi)).toMatchObject({
      id: personalRegional.id,
      validTo: '2026-04-30',
    });
    expect(await resolve(own.id, '2026-05-01', ownApi)).toMatchObject({
      id: newVersion.id,
      value: null,
    });
    expect(await resolve(other.id, '2026-05-01', ownApi)).toBeNull();
    expect(await resolve(other.id, '2026-05-01')).toMatchObject({
      id: regional.id,
    });

    await ops
      .patch(`/specializations/${specializationId}`, {
        directionIds: [t.directions.ADWAVE],
      })
      .expect(200);
    expect(await resolve(own.id, '2026-05-01')).toBeNull();
  });

  it('выбирает норматив за период по параметрам адреса periodCount и periodUnit', async () => {
    const specializationId = await spec();
    const directionId = t.directions.QAITADAN;
    const employee = await createEmployee(t.prisma, {
      directions: { create: { directionId } },
      specializations: { create: { specializationId } },
    });
    const monthly = await add({
      specializationId,
      context: 'EMPLOYEE',
      metric: 'UNITS_PER_MONTH',
      workUnitId: unitId,
      periodCount: 1,
      periodUnit: 'MONTH',
      value: '60',
      validFrom: '2026-01-01',
    });
    const resolve = async (periodCount: string) =>
      dataOf<Norm | null>(
        await ops
          .get(
            `/capacity-norms/applicable?${new URLSearchParams({
              employeeId: employee.id,
              specializationId,
              directionId,
              context: 'EMPLOYEE',
              metric: 'UNITS_PER_MONTH',
              workUnitId: unitId,
              periodCount,
              periodUnit: 'MONTH',
              date: '2026-06-01',
            })}`,
          )
          .expect(200),
      );
    expect(await resolve('1')).toMatchObject({ id: monthly.id, value: '60' });
    expect(await resolve('2')).toBeNull();
  });

  it('настраиваемая роль читает только свою команду, прямой ID и история не обходят область', async () => {
    const role = await createRole(ops, {
      grants: [{ resource: 'workload', level: 'READ', scope: 'TEAM' }],
    });
    const { api, session } = await loginWithRole(t, role.id);
    const own = await createEmployee(t.prisma, {
      managerUserId: session.user.id,
    });
    const other = await createEmployee(t.prisma);
    const scope = {
      metric: 'MAX_ACTIVE_PROJECTS',
      value: '5',
      validFrom: start,
    };
    const visible = await add({ ...scope, employeeId: own.id });
    const hidden = await add({
      ...scope,
      employeeId: other.id,
      comment: 'HiddenNorm',
    });
    await api.get(`/capacity-norms/${visible.id}`).expect(200);
    for (const path of [
      `/capacity-norms/${hidden.id}`,
      `/capacity-norms/${hidden.id}/history`,
    ])
      await api.get(path).expect(404);
    expect(
      dataOf<Page>(
        await api.get(`/capacity-norms?employeeId=${other.id}&q=HiddenNorm`),
      ).items,
    ).toEqual([]);
    await api.post(`/capacity-norms/${visible.id}/archive`).expect(403);
    await api
      .post(`/capacity-norms/${visible.id}/versions`, {
        value: '7',
        validFrom: '2021-01-01',
      })
      .expect(403);
  });

  it('право на справочники делегируется отдельно от чтения загрузки', async () => {
    const role = await createRole(ops, {
      grants: [{ resource: 'references', level: 'WRITE', scope: 'ALL' }],
    });
    const { api } = await loginWithRole(t, role.id);
    const result = dataOf<Norm>(
      await api
        .post('/capacity-norms', {
          specializationId: await spec(),
          metric: 'MAX_ACTIVE_PROJECTS',
          value: '3',
          validFrom: start,
        })
        .expect(201),
    );
    await api
      .post(`/capacity-norms/${result.id}/versions`, {
        value: '4',
        validFrom: '2021-01-01',
      })
      .expect(201);
    await api.post(`/capacity-norms/${result.id}/archive`).expect(200);
    await api.get(`/capacity-norms/${result.id}`).expect(403);
  });
});
