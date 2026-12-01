import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { claimVersion } from '../../../platform/records';
import { Clock } from '../../../platform/time/clock';
import { ClientAccess } from './client-access';
import {
  CONTACT_PERSONAL_FIELDS,
  contactData,
  contactView,
} from './client-record';
import type { ContactFields } from './sales.types';

@Injectable()
export class ContactsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly clients: ClientAccess,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}
  async list(access: AccessContext, clientId: string, page: PageRequest) {
    await this.clients.get(access, clientId, P.CLIENT_READ);
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.clientContact.findMany({
        where: { clientId },
        orderBy: [{ isPrimary: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.clientContact.count({ where: { clientId } }),
    ]);
    return toPage(rows.map(contactView), total, page);
  }
  create(access: AccessContext, clientId: string, fields: ContactFields) {
    return this.txHost.withTransaction(async () => {
      const client = await this.clients.get(access, clientId, P.CLIENT_WRITE);
      if (!client.isActive) throw new DomainError('CLIENT_NOT_AVAILABLE');
      const row = await this.txHost.tx.clientContact.create({
        data: {
          ...contactData(fields),
          clientId,
          createdById: access.userId,
          updatedById: access.userId,
        },
      });
      await this.record(null, contactView(row));
      return contactView(row);
    });
  }
  update(
    access: AccessContext,
    id: string,
    { version, ...fields }: Partial<ContactFields> & { version: number },
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const clientScope = this.clients.where(access, P.CLIENT_WRITE);
      await claimVersion(
        {
          updateMany: ({ where, data }) =>
            db.clientContact.updateMany({
              where: { AND: [where, { client: clientScope }] },
              data,
            }),
          count: ({ where }) =>
            db.clientContact.count({
              where: { AND: [where, { client: clientScope }] },
            }),
        },
        id,
        version,
      );
      const before = await this.loadEditable(id);
      const row = await db.clientContact.update({
        where: { id },
        data: {
          ...contactData(fields),
          updatedById: access.userId,
          ...(fields.isActive === false ? { isPrimary: false } : {}),
        },
      });
      await this.record(contactView(before), contactView(row));
      return contactView(row);
    });
  }
  anonymize(access: AccessContext, id: string, reason: string) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await claimVersion(db.clientContact, id);
      const before = await this.loadEditable(id);
      if (before.isActive) throw new DomainError('CONTACT_ACTIVE');
      const anonymizedAt = this.clock.now();
      const after = await db.clientContact.update({
        where: { id },
        data: {
          fullName: `Обезличенный контакт ${id.slice(0, 8)}`,
          position: null,
          phone: null,
          email: null,
          consentDocumentRef: null,
          isPrimary: false,
          anonymizedAt,
          anonymizedById: access.userId,
          updatedById: access.userId,
        },
      });
      await this.audit.eraseFields(
        'ClientContact',
        id,
        CONTACT_PERSONAL_FIELDS,
      );
      await this.audit.record({
        action: 'UPDATE',
        entityType: 'ClientContact',
        entityId: id,
        changes: {
          anonymizedAt: { from: null, to: anonymizedAt.toISOString() },
        },
        reason,
      });
      return contactView(after);
    });
  }
  private async loadEditable(id: string) {
    const row = await this.txHost.tx.clientContact.findUnique({
      where: { id },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    if (row.anonymizedAt) throw new DomainError('CONTACT_ANONYMIZED');
    return row;
  }
  private record(before: object | null, after: { id: string }) {
    return this.audit.recordChange({
      entityType: 'ClientContact',
      entityId: after.id,
      before,
      after,
    });
  }
}
