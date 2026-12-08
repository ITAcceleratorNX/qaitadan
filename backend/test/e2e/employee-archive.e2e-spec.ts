import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import { createEmployee, createPaymentTerm } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  errorOf,
  getMe,
  loginAs,
  postRefresh,
} from '../support/http';
import {
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import { Role } from '../support/roles';

describe('Архив сотрудника и отзыв доступа (ТЗ04-04)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let archivist: ApiClient;
  let accountant: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    const apiFor = async (...roles: Role[]) =>
      clientFor(t.server, await loginAs(t.server, t.prisma, ...roles));
    ops = await apiFor(Role.OPERATIONS_DIRECTOR);
    archivist = await apiFor(Role.OPERATIONS_DIRECTOR, Role.ADMIN);
    accountant = await apiFor(Role.ACCOUNTANT);
  });

  afterAll(async () => {
    await t.close();
  });

  it('отзывает сессию и сохраняет оплату; восстановление карточки не включает аккаунт', async () => {
    const worker = await loginAs(t.server, t.prisma, Role.PERFORMER);
    const employee = await createEmployee(t.prisma, {
      userId: worker.user.id,
      isProjectPerformer: false,
    });
    const term = await createPaymentTerm(t.prisma, employee.id);
    const path = `/employees/${employee.id}`;

    const denied = await ops.post(`${path}/archive`).expect(403);
    expect(errorOf(denied).code).toBe('STANDARD_ACCOUNT_FORBIDDEN');
    expect(
      await t.prisma.employee.findUniqueOrThrow({ where: { id: employee.id } }),
    ).toEqual(employee);
    await getMe(t.server, worker).expect(200);

    await archivist.post(`${path}/archive`).expect(200);
    await getMe(t.server, worker).expect(401);
    await postRefresh(t.server, worker.cookie).expect(401);
    expect(
      await t.prisma.paymentTerm.findUniqueOrThrow({ where: { id: term.id } }),
    ).toEqual(term);
    expect(await auditChanges(t, 'Employee', employee.id)).toEqual([
      { isActive: { from: true, to: false } },
    ]);
    expect(await auditChanges(t, 'User', worker.user.id)).toContainEqual({
      isActive: { from: true, to: false },
    });

    await archivist.post(`${path}/restore`).expect(200);
    expect(
      await t.prisma.user.findUniqueOrThrow({
        where: { id: worker.user.id },
        select: { isActive: true },
      }),
    ).toEqual({ isActive: false });
    await getMe(t.server, worker).expect(401);
  });

  it('системный аккаунт сначала должен быть отключён на сервере', async () => {
    const system = await loginAs(t.server, t.prisma, Role.ADMIN);
    const employee = await createEmployee(t.prisma, { userId: system.user.id });
    const path = `/employees/${employee.id}`;
    const response = await archivist.post(`${path}/archive`).expect(403);
    expect(errorOf(response).code).toBe('SERVER_ACCOUNT_FORBIDDEN');
    expect(
      await t.prisma.employee.findUniqueOrThrow({ where: { id: employee.id } }),
    ).toEqual(employee);
    await getMe(t.server, system).expect(200);

    await t.prisma.user.update({
      where: { id: system.user.id },
      data: { isActive: false },
    });
    await ops.post(`${path}/archive`).expect(200);
    expect(await auditChanges(t, 'User', system.user.id)).toEqual([]);
  });

  it('сохраняет сотрудника, его аккаунт и назначение при конфликте', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const worker = await projectActor(t, Role.PERFORMER);
    const assignment = await assignProject(ops, project.id, worker);
    const id = worker.employee.id;
    const response = await archivist
      .post(`/employees/${id}/archive`)
      .expect(409);

    expect(errorOf(response).code).toBe('EMPLOYEE_HAS_ASSIGNMENTS');
    expect(
      await t.prisma.employee.findUniqueOrThrow({ where: { id } }),
    ).toEqual(worker.employee);
    expect(
      await t.prisma.projectAssignment.count({
        where: { id: assignment.id, endReason: null },
      }),
    ).toBe(1);
    await worker.api.get('/auth/me').expect(200);

    const incompatible = await ops
      .patch(`/employees/${id}`, {
        version: worker.employee.version,
        directionIds: [t.directions.ADWAVE],
      })
      .expect(422);
    expect(errorOf(incompatible).code).toBe(
      'EMPLOYEE_SPECIALIZATION_DIRECTION_INVALID',
    );
  });

  it('одновременное назначение и архив не оставляют назначение на архивной карточке', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const worker = await projectActor(t, Role.PERFORMER);
    const id = worker.employee.id;
    const [archive, assign] = await Promise.all([
      archivist.post(`/employees/${id}/archive`),
      ops.post(`/projects/${project.id}/assignments`, {
        version: project.version,
        employeeId: id,
        projectRoleId: worker.projectRole.id,
      }),
    ]);
    const employee = await t.prisma.employee.findUniqueOrThrow({
      where: { id },
    });
    expect([archive.status, assign.status, employee.isActive]).toEqual(
      archive.status === 200 ? [200, 422, false] : [409, 201, true],
    );
    expect(
      await t.prisma.projectAssignment.count({
        where: { projectId: project.id, employeeId: id, endReason: null },
      }),
    ).toBe(employee.isActive ? 1 : 0);
  });
});
