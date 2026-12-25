import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditReader } from '../../../platform/audit/audit-reader';
import { ProjectRepository } from './project.repository';

/**
 * Поля, которые видит журнал проекта (ТЗ проектов §10, план D11). Цены, суммы и ставки сюда
 * не входят: их нет ни в ответе, ни в клиентском состоянии. Люди в журнале — id, имена
 * подставляются при чтении.
 */
const FIELDS = {
  Project: [
    'name',
    'description',
    'status',
    'responsibleUserId',
    'complexityLevelId',
    'complexityComment',
    'handedOverAt',
    'teamConfirmedAt',
    'startDate',
    'endDate',
    'launchedAt',
    'closedAt',
  ],
  ProjectPeriod: ['startsOn', 'endsOn'],
  ProjectAssignment: [
    'employeeId',
    'projectRoleId',
    'stage',
    'validFrom',
    'validTo',
    'endReason',
    'endComment',
  ],
} as const;
/** Закреплённые условия оплаты — только при compensation.read (ADR-27 D5). */
const COMPENSATION_FIELDS = ['paymentTermId', 'paymentTermFrom'] as const;
const PROLONGATION_FIELDS = [
  'prolongationDueOn',
  'prolongationResult',
  'refusalComment',
] as const;
type EntityType = keyof typeof FIELDS;
type Labelled =
  'responsibleUserId' | 'complexityLevelId' | 'employeeId' | 'projectRoleId';

export interface ProjectFieldChange {
  readonly field: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly fromLabel?: string | null;
  readonly toLabel?: string | null;
}

/** Журнал проекта: карточка, периоды и назначения из audit_log, новые первыми. */
@Injectable()
export class ProjectHistory {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly projects: ProjectRepository,
    private readonly audit: AuditReader,
  ) {}
  async list(access: AccessContext, projectId: string, after?: string) {
    const project = await this.projects.get(access, projectId, P.PROJECT_READ);
    const scope = { ASSIGNED: project.assigned };
    const team = access.allows(P.TEAM_READ, project.directionId, scope);
    const compensation = access.allows(
      P.COMPENSATION_READ,
      project.directionId,
      scope,
    );
    const prolongation = access.allows(
      P.PROLONGATION_READ,
      project.directionId,
      scope,
    );
    const db = this.txHost.tx;
    const [periods, assignments] = await Promise.all([
      db.projectPeriod.findMany({ where: { projectId }, select: { id: true } }),
      team
        ? db.projectAssignment.findMany({
            where: { projectId },
            select: { id: true },
          })
        : [],
    ]);
    const types: EntityType[] = team
      ? ['Project', 'ProjectPeriod', 'ProjectAssignment']
      : ['Project', 'ProjectPeriod'];
    const page = await this.audit.find(
      {
        entityType: types,
        entityIds: [
          projectId,
          ...periods.map((p) => p.id),
          ...assignments.map((a) => a.id),
        ],
      },
      { after, limit: 50 },
    );
    const entries = page.items.map((entry) => {
      const type = entry.entityType as EntityType;
      const fields: readonly string[] = [
        ...FIELDS[type],
        ...(type === 'ProjectPeriod' && prolongation
          ? PROLONGATION_FIELDS
          : []),
        ...(type === 'ProjectAssignment' && compensation
          ? COMPENSATION_FIELDS
          : []),
      ];
      return { entry, type, changes: fieldChanges(entry.changes, fields) };
    });
    const labels = await this.labels(entries);
    const items = entries
      .filter(({ changes }) => changes.length > 0)
      .map(({ entry, type, changes }) => ({
        id: entry.id,
        action: entry.action,
        occurredAt: entry.occurredAt,
        entityType: type,
        entityId: entry.entityId,
        actorUserId: entry.actorUserId,
        actorName: entry.actorUserId
          ? (labels.get(entry.actorUserId) ?? null)
          : null,
        changes: changes.map((change) =>
          isLabelled(change.field)
            ? {
                ...change,
                fromLabel: change.from && (labels.get(change.from) ?? null),
                toLabel: change.to && (labels.get(change.to) ?? null),
              }
            : change,
        ),
      }));
    return { items, nextCursor: page.meta.nextAfter };
  }
  /** Подписи людей, ролей и уровней сложности — по одному запросу на справочник. */
  private async labels(
    entries: readonly {
      entry: { actorUserId: string | null };
      changes: ProjectFieldChange[];
    }[],
  ) {
    const ids: Record<'user' | 'employee' | 'role' | 'level', Set<string>> = {
      user: new Set(),
      employee: new Set(),
      role: new Set(),
      level: new Set(),
    };
    const kind = {
      responsibleUserId: 'user',
      employeeId: 'employee',
      projectRoleId: 'role',
      complexityLevelId: 'level',
    } as const;
    for (const { entry, changes } of entries) {
      if (entry.actorUserId) ids.user.add(entry.actorUserId);
      for (const change of changes) {
        if (!isLabelled(change.field)) continue;
        const set = ids[kind[change.field]];
        if (change.from) set.add(change.from);
        if (change.to) set.add(change.to);
      }
    }
    const db = this.txHost.tx;
    const [users, employees, roles, levels] = await Promise.all([
      db.user.findMany({
        where: { id: { in: [...ids.user] } },
        select: { id: true, fullName: true },
      }),
      db.employee.findMany({
        where: { id: { in: [...ids.employee] } },
        select: { id: true, fullName: true },
      }),
      db.projectRole.findMany({
        where: { id: { in: [...ids.role] } },
        select: { id: true, name: true },
      }),
      db.projectComplexityLevel.findMany({
        where: { id: { in: [...ids.level] } },
        select: { id: true, name: true },
      }),
    ]);
    return new Map<string, string>([
      ...users.map((u) => [u.id, u.fullName] as const),
      ...employees.map((e) => [e.id, e.fullName] as const),
      ...roles.map((r) => [r.id, r.name] as const),
      ...levels.map((l) => [l.id, l.name] as const),
    ]);
  }
}
function isLabelled(field: string): field is Labelled {
  return (
    field === 'responsibleUserId' ||
    field === 'complexityLevelId' ||
    field === 'employeeId' ||
    field === 'projectRoleId'
  );
}
function fieldChanges(
  raw: unknown,
  fields: readonly string[],
): ProjectFieldChange[] {
  if (!raw || typeof raw !== 'object') return [];
  const diff = raw as Record<string, { from?: unknown; to?: unknown }>;
  return fields
    .filter((field) => field in diff)
    .map((field) => ({
      field,
      from: text(diff[field]?.from),
      to: text(diff[field]?.to),
    }));
}
function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}
