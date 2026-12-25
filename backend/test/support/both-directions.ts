import { randomUUID } from 'node:crypto';
import type { TestApp } from './app';
import { tableContents } from './db-contents';
import { type ApiClient, dataOf } from './http';
import { DECEMBER, type PayrollStand } from './production-payroll';
import { assignProject, projectActor, signedProject } from './projects';
import { Role } from './roles';

/**
 * Таргетолог проекта AdWave, который работает и в Production. Возвращается с ролью Production:
 * её используют назначения в проектах стенда.
 */
export async function workerOfBothDirections(
  t: TestApp,
  s: Pick<PayrollStand, 'ops' | 'accountant' | 'person' | 'directionId'>,
) {
  const worker = await projectActor(t, Role.PERFORMER, {
    directionId: t.directions.ADWAVE,
    projectRoleCode: 'TARGETOLOGIST',
  });
  const { project } = await signedProject(t, s.ops, s.accountant, {
    directionId: t.directions.ADWAVE,
  });
  await assignProject(s.ops, project.id, worker);
  const { projectRole } = await s.person();
  const { specializationId } = projectRole;
  if (!specializationId) throw new Error('No specialization');
  await t.prisma.employee.update({
    where: { id: worker.employee.id },
    data: {
      directions: { create: { directionId: s.directionId } },
      specializations: { create: { specializationId } },
    },
  });
  return { ...worker, projectRole };
}

export const calculateAdwave = (
  api: ApiClient,
  /** Действующая версия, если месяц уже рассчитан */
  expectedVersion?: number,
) =>
  api
    .post('/adwave-payroll/runs', {
      month: DECEMBER,
      expectedVersion,
      idempotencyKey: randomUUID(),
    })
    .expect(201);

/** Всё, что AdWave хранит и показывает за декабрь: Production ничего из этого не меняет. */
export const adwaveState = async (t: TestApp, api: ApiClient) => ({
  tables: await tableContents(t.prisma, 'adwave_%'),
  accruals: await t.prisma.accrual.findMany({
    where: { project: { directionId: t.directions.ADWAVE } },
    orderBy: { id: 'asc' },
  }),
  month: dataOf<object>(
    await api.get(`/adwave-payroll/months/${DECEMBER}`).expect(200),
  ),
});
