import { Injectable } from '@nestjs/common';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../platform/records';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  inComponentOrder,
  ADWAVE_ROLES,
  type AdwaveRole,
  type AdwaveGrade,
  type SchemeContent,
  invalid,
  validateScheme,
} from '../domain/adwave-scheme';

export const SCHEME_INCLUDE = {
  role: { select: { code: true } },
  components: { orderBy: { code: 'asc' } },
  tiers: { orderBy: { position: 'asc' } },
} as const;
export const loadScheme = (db: DatabaseClient, id: string) =>
  db.adwavePayScheme.findUniqueOrThrow({
    where: { id },
    include: SCHEME_INCLUDE,
  });
export type SchemeRow = Awaited<ReturnType<typeof loadScheme>>;
type Row = SchemeRow;
/** Сумма или процент из БД: decimal без двоичной арифметики. */
export interface DecimalValue {
  toFixed(digits: number): string;
}
type Fields = SchemeContent & {
  name: string;
  bonusStep?: number;
  validFrom: string;
  sourceId?: string | null;
  reason: string;
};
type Filter = PageRequest & {
  roleCode?: AdwaveRole;
  grade?: AdwaveGrade;
  status?: Row['status'];
  date?: string;
};

export function presentValues(r: {
  amount: DecimalValue | null;
  percent: DecimalValue | null;
}) {
  return {
    amount: r.amount?.toFixed(2) ?? null,
    percent: r.percent?.toFixed(4) ?? null,
  };
}

export function presentScheme(row: Row) {
  const { role, validFrom, validTo, components, tiers } = row;
  const values = presentValues;
  const roleCode =
    ADWAVE_ROLES.find((code) => code === role.code) ?? invalid('roleCode');
  return {
    id: row.id,
    version: row.version,
    name: row.name,
    status: row.status,
    directionId: row.directionId,
    projectRoleId: row.projectRoleId,
    grade: row.grade,
    bonusStep: row.bonusStep,
    sourceId: row.sourceId,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    roleCode,
    validFrom: utcToBusinessDate(validFrom),
    validTo: validTo && utcToBusinessDate(validTo),
    components: inComponentOrder(components).map((r) => ({
      code: r.code,
      state: r.state,
      serviceId: r.serviceId,
      ...values(r),
    })),
    tiers: tiers.map((r) => ({ lower: r.lower, upper: r.upper, ...values(r) })),
  };
}

/** Направление со схемами AdWave — по признаку направления, а не по его коду. */
export async function adwaveDirection(db: DatabaseClient) {
  const rows = await db.direction.findMany({
    where: { adwavePay: true },
    select: { id: true, isActive: true },
  });
  if (rows.length !== 1 || !rows[0])
    throw new DomainError('ADWAVE_DIRECTION_UNAVAILABLE');
  return rows[0];
}

@Injectable()
export class AdwaveSchemesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly changes: AdwavePayrollChanges,
  ) {}
  private async direction(access: AccessContext, permission: Permission) {
    const direction = await adwaveDirection(this.txHost.tx);
    if (!access.allows(permission, direction.id, {}))
      throw new DomainError('FORBIDDEN');
    if (permission === P.BASE_RATES_WRITE && !direction.isActive)
      throw new DomainError('ADWAVE_DIRECTION_UNAVAILABLE');
    return direction.id;
  }
  async list(access: AccessContext, filter: Filter) {
    const directionId = await this.direction(access, P.BASE_RATES_READ);
    const day = filter.date && businessDateToUtc(filter.date);
    // Роль в проекте (не системная роль): ищется по коду справочника
    const projectRole = filter.roleCode
      ? await this.txHost.tx.projectRole.findUnique({
          where: { code: filter.roleCode },
          select: { id: true },
        })
      : null;
    const where = {
      directionId,
      projectRoleId: filter.roleCode
        ? { in: projectRole ? [projectRole.id] : [] }
        : undefined,
      grade: filter.grade,
      status: filter.status,
      ...(day
        ? {
            validFrom: { lte: day },
            OR: [{ validTo: null }, { validTo: { gt: day } }],
          }
        : {}),
    };
    const db = this.txHost.tx.adwavePayScheme;
    const [rows, total] = await Promise.all([
      db.findMany({
        where,
        include: SCHEME_INCLUDE,
        ...pageWindow(filter),
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
      }),
      db.count({ where }),
    ]);
    return toPage(rows.map(presentScheme), total, filter);
  }
  private async locked(id: string, version: number, directionId: string) {
    const db = this.txHost.tx;
    await db.$queryRaw`SELECT 1 FROM adwave_pay_schemes WHERE id=${id}::uuid AND direction_id=${directionId}::uuid FOR UPDATE`;
    const row = await db.adwavePayScheme.findFirst({
      where: { id, directionId },
      include: SCHEME_INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    if (row.version !== version)
      throw new DomainError('CONCURRENT_MODIFICATION');
    return row;
  }
  private async serviceAllowed(
    serviceId: string | undefined | null,
    directionId: string,
  ) {
    if (
      serviceId &&
      !(await this.txHost.tx.service.count({
        where: {
          id: serviceId,
          isActive: true,
          OR: [{ directionId }, { directionId: null }],
        },
      }))
    )
      invalid('components.TIKTOK.serviceId');
  }
  save(
    access: AccessContext,
    body: Fields,
    edit?: { id: string; version: number },
  ) {
    return this.txHost.withTransaction(async () => {
      const directionId = await this.direction(access, P.BASE_RATES_WRITE);
      const db = this.txHost.tx;
      const before = edit
        ? await this.locked(edit.id, edit.version, directionId)
        : null;
      if (before && before.status !== 'DRAFT')
        throw new DomainError('FINANCIAL_RECORD_IMMUTABLE');
      validateScheme(body);
      const role = await db.projectRole.findFirst({
        where: { code: body.roleCode, isActive: true },
      });
      if (!role) invalid('roleCode');
      const scope = {
        directionId,
        projectRoleId: role.id,
        grade: body.grade ?? null,
      };
      await this.serviceAllowed(
        body.components.find((c) => c.code === 'TIKTOK')?.serviceId,
        directionId,
      );
      if (before && before.sourceId !== (body.sourceId ?? null))
        invalid('sourceId');
      if (
        body.sourceId &&
        !(await db.adwavePayScheme.count({
          where: { ...scope, id: body.sourceId, status: { not: 'DRAFT' } },
        }))
      )
        invalid('sourceId');
      const data = {
        ...scope,
        name: body.name,
        bonusStep: body.bonusStep ?? 3,
        validFrom: businessDateToUtc(body.validFrom),
        sourceId: body.sourceId,
        reason: body.reason,
      };
      const children = {
        components: { create: body.components },
        tiers: {
          create: body.tiers.map((t, position) => ({ ...t, position })),
        },
      };
      const after = before
        ? await db.adwavePayScheme.update({
            where: { id: before.id },
            data: {
              ...data,
              version: { increment: 1 },
              components: { deleteMany: {}, ...children.components },
              tiers: { deleteMany: {}, ...children.tiers },
            },
            include: SCHEME_INCLUDE,
          })
        : await db.adwavePayScheme.create({
            data: { ...data, ...children, createdById: access.userId },
            include: SCHEME_INCLUDE,
          });
      await this.record(before, after, body.reason);
      await this.changed(directionId, before, after);
      return presentScheme(after);
    });
  }
  action(
    access: AccessContext,
    id: string,
    version: number,
    reason: string,
    publish: boolean,
  ) {
    return this.txHost.withTransaction(async () => {
      const directionId = await this.direction(access, P.BASE_RATES_WRITE);
      const db = this.txHost.tx;
      // Serialize lifecycle changes before locking individual versions.
      await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${directionId}, 0))`;
      const before = await this.locked(id, version, directionId);
      if (
        before.status === 'ARCHIVED' ||
        (publish && before.status !== 'DRAFT')
      )
        throw new DomainError('FINANCIAL_RECORD_IMMUTABLE');
      if (publish) {
        const view = presentScheme(before);
        validateScheme(view, true);
        await this.serviceAllowed(
          view.components.find((c) => c.code === 'TIKTOK')?.serviceId,
          directionId,
        );
        const scope = {
          directionId,
          projectRoleId: before.projectRoleId,
          grade: before.grade,
          status: 'PUBLISHED' as const,
        };
        const latest = await db.adwavePayScheme.findFirst({
          where: scope,
          orderBy: { validFrom: 'desc' },
        });
        if (
          latest &&
          (latest.validFrom >= before.validFrom ||
            (before.sourceId && latest.id !== before.sourceId))
        )
          throw new DomainError('ADWAVE_PERIOD_CONFLICT', {
            field: 'validFrom',
          });
        if (latest && !latest.validTo) {
          const ended = await db.adwavePayScheme.update({
            where: { id: latest.id },
            data: { validTo: before.validFrom, version: { increment: 1 } },
          });
          await this.record(latest, ended, reason);
        }
      }
      const after = await db.adwavePayScheme.update({
        where: { id },
        data: {
          status: publish ? 'PUBLISHED' : 'ARCHIVED',
          version: { increment: 1 },
        },
        include: SCHEME_INCLUDE,
      });
      await this.record(before, after, reason);
      await this.changed(directionId, before, after);
      return presentScheme(after);
    });
  }
  /** Закреплённых ставок шаблон не меняет; услуги «Таргет + ТикТок» расчёт берёт и из него. */
  private changed(
    directionId: string,
    before: { version: number } | null,
    after: { id: string; version: number },
  ) {
    return this.changes.detect(directionId, {
      type: 'SCHEME',
      id: after.id,
      versionBefore: before?.version,
      versionAfter: after.version,
    });
  }
  private record(
    before: Pick<Row, 'status' | 'version' | 'validTo'> | null,
    after: Pick<Row, 'id' | 'status' | 'version' | 'validTo'>,
    reason: string,
  ) {
    const state = (r: typeof after | NonNullable<typeof before>) => ({
      status: r.status,
      version: r.version,
      validTo: r.validTo?.toISOString() ?? null,
    });
    return this.audit.recordChange({
      entityType: 'AdwavePayScheme',
      entityId: after.id,
      before: before && state(before),
      after: state(after),
      reason,
    });
  }
}
