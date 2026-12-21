import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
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
  ADWAVE_ROLES,
  type AdwaveRole,
  type AdwaveGrade,
  type SchemeContent,
  invalid,
  validateScheme,
} from '../domain/adwave-scheme';

const include = {
  role: { select: { code: true } },
  components: { orderBy: { code: 'asc' } },
  tiers: { orderBy: { position: 'asc' } },
} as const;
// Тип строки выводится из запроса: слой application не импортирует типы Prisma (ADR-12).
type Row = Awaited<ReturnType<AdwaveSchemesService['locked']>>;
type Fields = SchemeContent & {
  name: string;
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

function present(row: Row) {
  // Поля перечислены явно: автор и время создания в SchemeResponse не входят.
  const { role, validFrom, validTo, components, tiers } = row;
  const fields = {
    id: row.id,
    version: row.version,
    status: row.status,
    name: row.name,
    grade: row.grade,
    reason: row.reason,
    sourceId: row.sourceId,
    directionId: row.directionId,
    projectRoleId: row.projectRoleId,
  };
  const values = (r: Row['components'][number] | Row['tiers'][number]) => ({
    amount: r.amount?.toFixed(2) ?? null,
    percent: r.percent?.toFixed(4) ?? null,
  });
  const roleCode =
    ADWAVE_ROLES.find((code) => code === role.code) ?? invalid('roleCode');
  return {
    ...fields,
    roleCode,
    validFrom: utcToBusinessDate(validFrom),
    validTo: validTo && utcToBusinessDate(validTo),
    components: components.map((r) => ({
      code: r.code,
      state: r.state,
      serviceId: r.serviceId,
      ...values(r),
    })),
    tiers: tiers.map((r) => ({ lower: r.lower, upper: r.upper, ...values(r) })),
  };
}

@Injectable()
export class AdwaveSchemesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}
  private async direction(access: AccessContext, permission: Permission) {
    const direction = await this.txHost.tx.direction.findUnique({
      where: { code: 'ADWAVE' },
      select: { id: true, isActive: true },
    });
    if (!direction || !access.allows(permission, direction.id, {}))
      throw new DomainError('FORBIDDEN');
    if (permission === P.BASE_RATES_WRITE && !direction.isActive)
      invalid('directionId');
    return direction.id;
  }
  async list(access: AccessContext, filter: Filter) {
    const directionId = await this.direction(access, P.BASE_RATES_READ);
    const day = filter.date && businessDateToUtc(filter.date);
    const where = {
      directionId,
      // Проектная роль из справочника, не роль CRM.
      role: { is: { code: filter.roleCode } },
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
        include,
        ...pageWindow(filter),
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
      }),
      db.count({ where }),
    ]);
    return toPage(rows.map(present), total, filter);
  }
  private async locked(id: string, version: number, directionId: string) {
    const db = this.txHost.tx;
    await db.$queryRaw`SELECT 1 FROM adwave_pay_schemes WHERE id=${id}::uuid AND direction_id=${directionId}::uuid FOR UPDATE`;
    const row = await db.adwavePayScheme.findFirst({
      where: { id, directionId },
      include,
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
            include,
          })
        : await db.adwavePayScheme.create({
            data: { ...data, ...children, createdById: access.userId },
            include,
          });
      await this.record(before, after, body.reason);
      return present(after);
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
        const view = present(before);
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
        include,
      });
      await this.record(before, after, reason);
      return present(after);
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
