import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { claimVersion } from '../../../platform/records';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';

@Injectable()
export class DocumentTemplates {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}
  async list(page: PageRequest) {
    const [rows, total] = await Promise.all([
      this.txHost.tx.contractTemplate.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      this.txHost.tx.contractTemplate.count(),
    ]);
    return toPage(rows.map(present), total, page);
  }
  create(
    access: AccessContext,
    fields: {
      name: string;
      documentId: string;
      validFrom: string;
      validTo?: string | null;
      templateKey?: string;
      requestKey?: string;
    },
  ) {
    return this.txHost.withTransaction(async () => {
      const key = fields.templateKey ?? randomUUID();
      await this.txHost.tx
        .$queryRaw`SELECT id FROM contract_templates WHERE template_key = ${key}::uuid FOR UPDATE`;
      if (fields.validTo && fields.validTo < fields.validFrom)
        throw new DomainError('CONTRACT_TEMPLATE_INVALID');
      const document = await this.txHost.tx.document.findFirst({
        where: {
          id: fields.documentId,
          type: 'TEMPLATE',
          content: { isNot: null },
        },
      });
      if (!document) throw new DomainError('CONTRACT_TEMPLATE_INVALID');
      if (fields.requestKey) {
        const previous = await this.txHost.tx.contractTemplate.findUnique({
          where: { requestKey: fields.requestKey },
        });
        if (previous) {
          const hashes = await this.txHost.tx.documentContent.findMany({
            where: { documentId: { in: [previous.documentId, document.id] } },
            select: { sha256: true },
          });
          if (
            previous.name !== fields.name ||
            utcToBusinessDate(previous.validFrom) !== fields.validFrom ||
            (previous.validTo && utcToBusinessDate(previous.validTo)) !==
              (fields.validTo ?? null) ||
            (fields.templateKey &&
              previous.templateKey !== fields.templateKey) ||
            new Set(hashes.map((h) => h.sha256)).size !== 1
          )
            throw new DomainError('CONCURRENT_MODIFICATION');
          return present(previous);
        }
      }
      const last = await this.txHost.tx.contractTemplate.aggregate({
        where: { templateKey: key },
        _max: { versionNo: true },
      });
      if (fields.templateKey && !last._max.versionNo)
        throw new DomainError('NOT_FOUND');
      const after = await this.txHost.tx.contractTemplate.create({
        data: {
          name: fields.name,
          requestKey: fields.requestKey,
          documentId: document.id,
          templateKey: key,
          versionNo: (last._max.versionNo ?? 0) + 1,
          validFrom: businessDateToUtc(fields.validFrom),
          validTo: fields.validTo ? businessDateToUtc(fields.validTo) : null,
        },
      });
      await this.audit.recordChange({
        entityType: 'ContractTemplate',
        entityId: after.id,
        before: null,
        after: {
          documentId: document.id,
          templateKey: key,
          versionNo: after.versionNo,
          actorId: access.userId,
        },
      });
      return present(after);
    });
  }
  archive(id: string, version: number) {
    return this.txHost.withTransaction(async () => {
      await claimVersion(this.txHost.tx.contractTemplate, id, version);
      const before = await this.txHost.tx.contractTemplate.findUniqueOrThrow({
        where: { id },
      });
      const after = await this.txHost.tx.contractTemplate.update({
        where: { id },
        data: { isActive: false },
      });
      await this.audit.recordChange({
        entityType: 'ContractTemplate',
        entityId: id,
        before,
        after,
      });
      return present(after);
    });
  }
}
function present(row: {
  id: string;
  templateKey: string;
  versionNo: number;
  name: string;
  documentId: string;
  validFrom: Date;
  validTo: Date | null;
  isActive: boolean;
  version: number;
  createdAt: Date;
}) {
  return {
    id: row.id,
    templateKey: row.templateKey,
    versionNo: row.versionNo,
    name: row.name,
    documentId: row.documentId,
    isActive: row.isActive,
    version: row.version,
    createdAt: row.createdAt,
    validFrom: utcToBusinessDate(row.validFrom),
    validTo: row.validTo && utcToBusinessDate(row.validTo),
  };
}
