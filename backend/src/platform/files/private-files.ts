import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../audit/audit-writer';
import { DomainError } from '../errors/domain-error';
import { validateFile, validateResultFile } from './file-validation';

@Injectable()
export class PrivateFiles {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}
  validate = validateFile;
  validateResult = validateResultFile;
  async save(
    fileName: string,
    file: Awaited<ReturnType<typeof validateFile>>,
    binding: {
      type: string;
      dealId?: string;
      contractId?: string;
      contractVersionId?: string;
      proposalId?: string;
      taskId?: string;
    },
  ) {
    const { proposalId, ...fields } = binding;
    const row = await this.txHost.tx.document.create({
      data: {
        ...fields,
        fileName,
        mimeType: file.mimeType,
        sizeBytes: file.bytes.length,
        content: {
          create: {
            bytes: file.bytes,
            sha256: createHash('sha256').update(file.bytes).digest('hex'),
            proposalId,
          },
        },
      },
    });
    await this.audit.recordChange({
      entityType: 'Document',
      entityId: row.id,
      before: null,
      after: {
        type: row.type,
        dealId: row.dealId,
        contractVersionId: row.contractVersionId,
        taskId: row.taskId,
      },
    });
    return {
      id: row.id,
      fileName: row.fileName,
      type: row.type,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      uploadedAt: row.uploadedAt,
      proposalId: proposalId ?? null,
      contractVersionId: row.contractVersionId,
    };
  }
  async get(id: string) {
    const row = await this.txHost.tx.document.findUnique({
      where: { id },
      include: { content: true },
    });
    if (!row?.content) throw new DomainError('NOT_FOUND');
    return { ...row, content: row.content };
  }
}
