import { DomainError } from '../../../platform/errors/domain-error';
import {
  assertSelectable,
  type DatabaseClient,
} from '../../../platform/records';
import type { EnumCode } from '../domain/enum-labels';
import type { EmployeeRecord } from './employee-record';
import { SpecializationsService } from './specializations.service';

export interface EmployeeSpecializationInput {
  readonly name: string;
  /** omitted — keep existing level on update; null — clear it */
  readonly level?: EnumCode<'capacityLevel'> | null;
}

interface QualificationInput {
  readonly db: DatabaseClient;
  readonly specializations: SpecializationsService;
  readonly before?: EmployeeRecord;
  readonly input?: readonly (string | EmployeeSpecializationInput)[];
  readonly directionIds: readonly string[];
  readonly isProjectPerformer: boolean;
  readonly isActive: boolean;
  readonly checkAssignments?: boolean;
}

export async function employeeQualificationData({
  db,
  specializations,
  before,
  input,
  directionIds,
  isProjectPerformer,
  isActive,
  checkAssignments = false,
}: QualificationInput) {
  const { requested, specializationIds } = await resolveSpecializations(
    db,
    specializations,
    before,
    input,
  );
  const available = await db.specialization.findMany({
    where: { id: { in: specializationIds } },
    select: { id: true, directions: { select: { directionId: true } } },
  });

  assertProjectQualification(
    isActive,
    isProjectPerformer,
    directionIds,
    specializationIds,
  );
  if (hasIncompatibleSpecialization(available, directionIds))
    throw new DomainError('EMPLOYEE_SPECIALIZATION_DIRECTION_INVALID');

  if (checkAssignments && before)
    await assertAssignmentsCompatible(
      db,
      before.id,
      isProjectPerformer,
      directionIds,
      specializationIds,
    );

  return {
    specializationIds,
    specializations: specializationLinks(
      input,
      requested,
      specializationIds,
      before,
    ),
  };
}

async function resolveSpecializations(
  db: DatabaseClient,
  service: SpecializationsService,
  before: EmployeeRecord | undefined,
  input: QualificationInput['input'],
) {
  const requested = input?.map((entry) =>
    typeof entry === 'string' ? { name: entry } : entry,
  );
  const specializationIds = input
    ? await service.findOrCreate(requested?.map(({ name }) => name) ?? [])
    : (before?.specializations.map(({ specialization }) => specialization.id) ??
      []);
  if (new Set(specializationIds).size !== specializationIds.length)
    throw new DomainError('EMPLOYEE_SPECIALIZATION_DUPLICATE');
  await assertSelectable(
    db.specialization,
    'SPECIALIZATION_NOT_AVAILABLE',
    specializationIds,
    before?.specializations.map(({ specialization }) => specialization.id),
  );
  return { requested, specializationIds };
}

function assertProjectQualification(
  active: boolean,
  isProjectPerformer: boolean,
  directionIds: readonly string[],
  specializationIds: readonly string[],
): void {
  if (
    active &&
    isProjectPerformer &&
    (!directionIds.length || !specializationIds.length)
  )
    throw new DomainError('EMPLOYEE_PROJECT_QUALIFICATION_REQUIRED');
}

function specializationLinks(
  input: QualificationInput['input'],
  requested: readonly EmployeeSpecializationInput[] | undefined,
  ids: readonly string[],
  before: EmployeeRecord | undefined,
) {
  if (input === undefined) return undefined;
  return ids.map((specializationId, index) => {
    const level = requested?.[index]?.level;
    return {
      specializationId,
      level:
        level === undefined
          ? (before?.specializations.find(
              ({ specialization }) => specialization.id === specializationId,
            )?.level ?? null)
          : level,
    };
  });
}

function hasIncompatibleSpecialization(
  specializations: readonly {
    readonly directions: readonly { readonly directionId: string }[];
  }[],
  employeeDirectionIds: readonly string[],
): boolean {
  return specializations.some(
    ({ directions }) =>
      directions.length > 0 &&
      !directions.some(({ directionId }) =>
        employeeDirectionIds.includes(directionId),
      ),
  );
}

async function assertAssignmentsCompatible(
  db: DatabaseClient,
  employeeId: string,
  isProjectPerformer: boolean,
  directionIds: readonly string[],
  specializationIds: readonly string[],
): Promise<void> {
  const assignments = await db.projectAssignment.findMany({
    where: { employeeId, endReason: null },
    select: {
      project: { select: { directionId: true } },
      deal: { select: { directionId: true } },
      projectRole: {
        select: {
          specializationId: true,
          specialization: {
            select: { directions: { select: { directionId: true } } },
          },
        },
      },
    },
  });
  const invalid = assignments.some(({ project, deal, projectRole }) => {
    const assignmentDirectionId = project?.directionId ?? deal?.directionId;
    const directions = projectRole.specialization?.directions ?? [];
    return (
      !isProjectPerformer ||
      !assignmentDirectionId ||
      !directionIds.includes(assignmentDirectionId) ||
      (projectRole.specializationId !== null &&
        (!specializationIds.includes(projectRole.specializationId) ||
          (directions.length > 0 &&
            !directions.some(
              ({ directionId }) => directionId === assignmentDirectionId,
            ))))
    );
  });
  if (invalid)
    throw new DomainError('EMPLOYEE_SPECIALIZATION_DIRECTION_INVALID');
}
