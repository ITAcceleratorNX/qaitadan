import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../platform/records';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import type { EnumCode } from '../domain/enum-labels';
import { REFERENCE_SELECT } from './catalog';

/** К чему относится норматив. Роль, сотрудник или оба: личный норматив в этой роли. */
export interface NormSubject {
  readonly specializationId?: string | null;
  readonly level?: EnumCode<'capacityLevel'> | null;
  readonly context?: EnumCode<'capacityContext'>;
  readonly periodCount?: number | null;
  readonly periodUnit?: EnumCode<'capacityPeriodUnit'> | null;
  readonly projectRoleId?: string | null;
  readonly employeeId?: string | null;
  /** null — во всех направлениях. */
  readonly directionId?: string | null;
  readonly metric: EnumCode<'capacityMetric'>;
  /** Единица числового объёма работ. */
  readonly workUnitId?: string | null;
}

export const SELECT = {
  id: true,
  specialization: { select: { id: true, name: true } },
  level: true,
  context: true,
  periodCount: true,
  periodUnit: true,
  minValue: true,
  maxValue: true,
  comment: true,
  isActive: true,
  version: true,
  createdById: true,
  createdBy: { select: { fullName: true } },
  createdAt: true,
  projectRole: REFERENCE_SELECT,
  employee: { select: { id: true, fullName: true } },
  direction: REFERENCE_SELECT,
  metric: true,
  workUnit: REFERENCE_SELECT,
  value: true,
  validFrom: true,
  validTo: true,
} as const;

export const findNorms = (db: DatabaseClient, subject: NormSubject) =>
  db.capacityNorm.findMany({ where: scopeFields(subject), select: SELECT });

export type NormRecord = Awaited<ReturnType<typeof findNorms>>[number];

type NormFilter =
  | { directionId: { in: string[] } }
  | { directionId: null }
  | { employeeId: null }
  | { employee: { managerUserId: string } }
  | { employeeId: string }
  | { OR: NormFilter[] };

/** Нормативы ролей видны всем, у кого есть право на загрузку, личные — по его области. */
export function visibleNorms(access: AccessContext) {
  return scopeWhere<NormFilter>(access, P.WORKLOAD_READ, {
    direction: (directionIds) => ({
      OR: [{ directionId: null }, { directionId: { in: directionIds } }],
    }),
    scopes: {
      SELF: ({ employeeId }) =>
        employeeId ? { OR: [{ employeeId }, { employeeId: null }] } : null,
      TEAM: ({ userId }) => ({
        OR: [{ employeeId: null }, { employee: { managerUserId: userId } }],
      }),
    },
  });
}

export function toView({ createdBy, ...norm }: NormRecord) {
  return {
    ...norm,
    createdByName: createdBy?.fullName ?? null,
    value: norm.value?.toString() ?? null,
    minValue: norm.minValue?.toString() ?? null,
    maxValue: norm.maxValue?.toString() ?? null,
    validFrom: utcToBusinessDate(norm.validFrom),
    validTo: norm.validTo && utcToBusinessDate(norm.validTo),
  };
}

export type NormView = ReturnType<typeof toView>;

/** В журнале вместо имени сотрудника и автора только id: их можно обезличить (§12.4). */
export function toAudit({ employee, ...state }: NormView) {
  const result = { ...state, employeeId: employee?.id ?? null };
  delete (result as Partial<typeof result>).version;
  delete (result as Partial<typeof result>).createdByName;
  return result;
}

export function scopeFields(subject: NormSubject) {
  return {
    ...subject,
    projectRoleId: subject.specializationId ? undefined : subject.projectRoleId,
  };
}

export function subjectOf(record: {
  projectRoleId: string | null;
  employeeId: string | null;
  specializationId: string | null;
  directionId: string | null;
  workUnitId: string | null;
  metric: EnumCode<'capacityMetric'>;
  level: string | null;
  context: string;
  periodCount: number | null;
  periodUnit: string | null;
}): NormSubject {
  return {
    projectRoleId: record.projectRoleId,
    employeeId: record.employeeId,
    specializationId: record.specializationId,
    directionId: record.directionId,
    workUnitId: record.workUnitId,
    metric: record.metric,
    level: record.level as NormSubject['level'],
    context: record.context as NormSubject['context'],
    periodCount: record.periodCount,
    periodUnit: record.periodUnit as NormSubject['periodUnit'],
  };
}

export async function normSubject(db: DatabaseClient, fields: NormSubject) {
  const role = fields.projectRoleId
    ? await db.projectRole.findUnique({
        where: { id: fields.projectRoleId },
      })
    : null;
  if (
    role?.specializationId &&
    fields.specializationId &&
    role.specializationId !== fields.specializationId.toLowerCase()
  )
    throw new DomainError('CAPACITY_NORM_SCOPE_INVALID');
  return {
    metric: fields.metric,
    projectRoleId: fields.projectRoleId?.toLowerCase() ?? null,
    employeeId: fields.employeeId?.toLowerCase() ?? null,
    specializationId:
      fields.specializationId?.toLowerCase() ?? role?.specializationId ?? null,
    directionId: fields.directionId?.toLowerCase() ?? null,
    workUnitId: fields.workUnitId?.toLowerCase() ?? null,
    level: fields.level ?? null,
    context: fields.context ?? 'EMPLOYEE',
    periodCount:
      fields.periodCount === undefined
        ? fields.metric === 'UNITS_PER_MONTH'
          ? 1
          : null
        : fields.periodCount,
    periodUnit:
      fields.periodUnit === undefined
        ? fields.metric === 'UNITS_PER_MONTH'
          ? 'MONTH'
          : null
        : fields.periodUnit,
  };
}
