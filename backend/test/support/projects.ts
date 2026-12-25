import { Role } from './roles';
import type { TestApp } from './app';
import { salesActor } from './sales';
import { createEmployee } from './factories';
import { type ApiClient, dataOf } from './http';
import {
  type VersionView,
  draftContract,
  approveVersion,
  launchedProjectId,
  signApproved,
} from './contracts';
export interface PeriodView {
  id: string;
  version: number;
  startsOn: string;
  endsOn: string;
  prolongationResult?: string;
  prolongationDueOn?: string;
  items: ScopeView[];
}
export interface ScopeView {
  id: string;
  name: string;
  plannedVolume: string | null;
  unitPrice?: string;
  totalPrice?: string;
  completedVolume: string;
}
export interface ProjectView {
  id: string;
  version: number;
  directionId: string;
  dealId: string;
  contractId: string;
  name: string;
  status: string;
  latestPeriod: PeriodView;
  responsibleUserId?: string | null;
  handedOverAt?: string | null;
}
export interface AssignmentView {
  id: string;
  version: number;
  employeeId: string;
  stage: string;
  validFrom: string;
  validTo: string | null;
  endReason: string | null;
  sourceAssignmentId: string | null;
  replacedByAssignmentId: string | null;
}
export async function projectActor(
  t: TestApp,
  role: Role,
  options: {
    directionId?: string;
    projectRoleCode?: string;
    managerUserId?: string;
    roles?: Role[];
  } = {},
) {
  const directionId = options.directionId ?? t.directions.QAITADAN;
  const actor = await salesActor(t, options.roles ?? [role], [directionId]);
  const code =
    options.projectRoleCode ??
    (role === Role.TEAM_LEAD
      ? 'TEAM_LEAD'
      : role === Role.OPERATIONS_MARKETER
        ? 'OPERATIONS_MARKETER'
        : 'SMM');
  const projectRole = await t.prisma.projectRole.findUniqueOrThrow({
    where: { code },
  });
  const employee = await createEmployee(t.prisma, {
    userId: actor.user.id,
    email: 'project-member@test.local',
    phone: '+77001234567',
    managerUserId: options.managerUserId ?? null,
    directions: { create: { directionId } },
    ...(projectRole.specializationId
      ? {
          specializations: {
            create: { specializationId: projectRole.specializationId },
          },
        }
      : {}),
  });
  return { ...actor, employee, projectRole, directionId };
}
/** Позиция объёма договора: единица работ и объём за период. */
export interface ScopeLine {
  readonly name: string;
  readonly workUnitId: string;
  readonly volume: string;
  /** Цена позиции; по умолчанию 100,25 и 50 — суммы договора тесту не важны. */
  readonly unitPrice?: string;
}
export async function projectContract(
  t: TestApp,
  ops: ApiClient,
  options: { directionId?: string; ownerId?: string; scope?: ScopeLine[] } = {},
) {
  const fixture = await draftContract(t, ops, {
    directionId: options.directionId ?? t.directions.QAITADAN,
    ...(options.ownerId ? { ownerId: options.ownerId } : {}),
  });
  const unit = await t.prisma.workUnit.findFirstOrThrow();
  const version = dataOf<VersionView>(
    await ops
      .put(`/contract-versions/${fixture.version.id}`, {
        version: fixture.version.version,
        currency: 'KZT',
        startsOn: '2026-12-01',
        endsOn: '2026-12-31',
        periodLength: 1,
        periodUnit: 'MONTH',
        items: (
          options.scope ?? [
            { name: 'Объём проекта', workUnitId: unit.id, volume: '8' },
            { name: 'Другой объём', workUnitId: unit.id, volume: '4' },
          ]
        ).map((line, index) => ({
          source: 'MANUAL',
          name: line.name,
          billingType: 'MONTHLY',
          workUnitId: line.workUnitId,
          volume: line.volume,
          quantity: '1',
          unitPrice: line.unitPrice ?? (index === 0 ? '100.25' : '50'),
        })),
      })
      .expect(200),
  );
  return { ...fixture, version };
}
export async function signedProject(
  t: TestApp,
  ops: ApiClient,
  accountant: ApiClient,
  options: {
    directionId?: string;
    responsibleUserId?: string;
    /** Менеджер сделки: по его условиям считается комиссия. */
    ownerId?: string;
    scope?: ScopeLine[];
  } = {},
) {
  const fixture = await projectContract(t, ops, options);
  await approveVersion(ops, fixture.version);
  // Проект запускается подписанием (ADR-27): ручного создания в обычном пути нет
  const contract = await signApproved(accountant, fixture.contract.id);
  const projectId = await launchedProjectId(ops, contract.id);
  let project = dataOf<ProjectView>(
    await ops.get(`/projects/${projectId}`).expect(200),
  );
  if (options.responsibleUserId)
    project = dataOf<ProjectView>(
      await ops
        .patch(`/projects/${projectId}`, {
          version: project.version,
          responsibleUserId: options.responsibleUserId,
        })
        .expect(200),
    );
  return { ...fixture, contract, project };
}
export async function assignProject(
  ops: ApiClient,
  projectId: string,
  actor: Awaited<ReturnType<typeof projectActor>>,
  /** Начало участия; по умолчанию — сегодня. */
  validFrom?: string,
) {
  const project = dataOf<ProjectView>(
    await ops.get(`/projects/${projectId}`).expect(200),
  );
  return dataOf<AssignmentView>(
    await ops
      .post(`/projects/${projectId}/assignments`, {
        version: project.version,
        employeeId: actor.employee.id,
        projectRoleId: actor.projectRole.id,
        validFrom,
      })
      .expect(201),
  );
}
export async function allocate(
  ops: ApiClient,
  projectId: string,
  scopeItemId: string,
  assignmentId: string,
  volume: string,
) {
  const project = dataOf<ProjectView>(
    await ops.get(`/projects/${projectId}`).expect(200),
  );
  return ops.put(`/projects/${projectId}/scope-assignments`, {
    version: project.version,
    scopeItemId,
    assignmentId,
    plannedVolume: volume,
  });
}

/** Созвон пролонгации проведён: без него «Продлён» не записывается (PROLONGATION_CALL_REQUIRED). */
export async function holdProlongationCall(api: ApiClient, periodId: string) {
  await api
    .put(`/prolongations/${periodId}/call`, {
      version: 0,
      callHeld: true,
      callAt: '2026-12-20T10:00:00+05:00',
      callSummary: 'Клиент продлевает',
    })
    .expect(200);
}
