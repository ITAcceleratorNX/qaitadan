import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import {
  activeFilter,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../platform/http/page';
import { claimVersion } from '../../../platform/records';
import { assertIdentifier } from '../domain/identifier';
import { clientInclude, clientAudit } from './client-record';
import type { ClientFields, ClientFilter } from './sales.types';
import { ClientAccess } from './client-access';
import { ClientDuplicates } from './client-duplicates';

@Injectable()
export class ClientsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly scope: ClientAccess,
    private readonly duplicates: ClientDuplicates,
  ) {}
  async list(access: AccessContext, filter: ClientFilter) {
    const db = this.txHost.tx;
    const where = {
      AND: [
        this.scope.where(access, P.CLIENT_MINIMAL_READ),
        filter.status && filter.status !== 'all'
          ? this.scope.where(access, P.CLIENT_READ)
          : {},
        {
          name: searchFilter(filter.q),
          isActive: filter.status ? activeFilter(filter.status) : undefined,
        },
      ],
    };
    const [rows, total] = await Promise.all([
      db.client.findMany({
        where,
        include: clientInclude(access),
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      db.client.count({ where }),
    ]);
    const summaries = await this.scope.summaries(
      access,
      rows.map((row) => row.id),
    );
    return toPage(
      rows.map((row) => ({ ...row, summary: summaries.get(row.id) })),
      total,
      filter,
    );
  }
  async get(
    access: AccessContext,
    id: string,
    permission: Permission = P.CLIENT_MINIMAL_READ,
  ) {
    return this.scope.get(access, id, permission);
  }
  create(access: AccessContext, fields: ClientFields) {
    return this.txHost.withTransaction(async () => {
      assertIdentifier(fields.binIin);
      await this.duplicates.assertNoHidden(access, fields);
      const row = await this.txHost.tx.client.create({
        data: {
          ...fields,
          requisites: fields.requisites ? { ...fields.requisites } : undefined,
          createdById: access.userId,
          updatedById: access.userId,
        },
        include: clientInclude(access),
      });
      await this.audit.recordChange({
        entityType: 'Client',
        entityId: row.id,
        before: null,
        after: clientAudit(row),
      });
      return row;
    });
  }
  update(
    access: AccessContext,
    id: string,
    { version, ...fields }: Partial<ClientFields> & { version: number },
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const scope = this.scope.where(access, P.CLIENT_WRITE);
      await claimVersion(
        {
          updateMany: ({ where, data }) =>
            db.client.updateMany({ where: { AND: [where, scope] }, data }),
          count: ({ where }) =>
            db.client.count({ where: { AND: [where, scope] } }),
        },
        id,
        version,
      );
      const before = await this.scope.get(access, id, P.CLIENT_WRITE);
      assertIdentifier(fields.binIin);
      const { requisites, ...rest } = fields;
      if (requisites === null) {
        // JSON null без зависимости use case от Prisma.JsonNull.
        await db.$executeRaw`UPDATE clients SET requisites = NULL WHERE id = ${id}::uuid`;
      }
      const after = await db.client.update({
        where: { id },
        data: {
          ...rest,
          requisites: requisites ? { ...requisites } : undefined,
          updatedById: access.userId,
        },
        include: clientInclude(access),
      });
      await this.audit.recordChange({
        entityType: 'Client',
        entityId: id,
        before: clientAudit(before),
        after: clientAudit(after),
      });
      return after;
    });
  }
}
