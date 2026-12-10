import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { Clock } from '../../../platform/time/clock';
import { ContractLocks } from './contract-locks';
import { ContractRepository } from './contract.repository';
import type { PageRequest } from '../../../platform/http/page';
import { pageWindow, toPage } from '../../../platform/http/page';
export interface ContractComment {
  kind: string;
  text: string;
  clause?: string | null;
  receivedOn: string;
  documentId?: string;
}
@Injectable()
export class ContractArtifacts {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly locks: ContractLocks,
    private readonly contracts: ContractRepository,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}
  async requireFiles(id: string) {
    const files = await this.txHost.tx.document.findMany({
      where: {
        contractVersionId: id,
        type: { in: ['CONTRACT_DRAFT', 'APPENDIX'] },
        content: { isNot: null },
      },
      select: { type: true },
    });
    if (
      !files.some((f) => f.type === 'CONTRACT_DRAFT') ||
      !files.some((f) => f.type === 'APPENDIX')
    )
      throw new DomainError('DOCUMENT_FILES_REQUIRED');
  }
  async reviews(access: AccessContext, id: string, page: PageRequest) {
    await this.contracts.getVersion(access, id, P.CONTRACT_READ);
    const [rows, total] = await Promise.all([
      this.txHost.tx.contractReview.findMany({
        where: { contractVersionId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      this.txHost.tx.contractReview.count({ where: { contractVersionId: id } }),
    ]);
    const actors = await this.txHost.tx.user.findMany({
      where: { id: { in: rows.map((row) => row.actorId) } },
      select: { id: true, fullName: true },
    });
    const names = new Map(actors.map((actor) => [actor.id, actor.fullName]));
    return toPage(
      rows.map((row) => ({
        ...presentReview(row),
        actorName: names.get(row.actorId) ?? 'Сотрудник',
      })),
      total,
      page,
    );
  }
  review(
    access: AccessContext,
    id: string,
    version: number,
    fields: ContractComment,
  ) {
    return this.locks.withVersion(
      access,
      id,
      P.CONTRACT_WRITE,
      version,
      async (before, head) => {
        if (head.signedOn) throw new DomainError('CONTRACT_STATE_INVALID');
        if (
          fields.documentId &&
          !(await this.txHost.tx.document.count({
            where: {
              id: fields.documentId,
              contractVersionId: id,
              content: { isNot: null },
            },
          }))
        )
          throw new DomainError('DOCUMENT_BINDING_INVALID');
        const after = await this.txHost.tx.contractReview.create({
          data: {
            contractVersionId: id,
            actorId: access.userId,
            kind: fields.kind,
            text: fields.text,
            clause: fields.clause,
            receivedOn: businessDateToUtc(fields.receivedOn),
            documentId: fields.documentId,
            createdAt: this.clock.now(),
          },
        });
        await this.audit.recordChange({
          entityType: 'ContractReview',
          entityId: after.id,
          before: null,
          after: {
            contractVersionId: id,
            kind: after.kind,
            actorId: access.userId,
          },
        });
        return presentReview(after);
      },
    );
  }
}
function presentReview(row: {
  id: string;
  contractVersionId: string;
  kind: string;
  text: string;
  clause: string | null;
  receivedOn: Date;
  documentId: string | null;
  actorId: string;
  createdAt: Date;
}) {
  return { ...row, receivedOn: utcToBusinessDate(row.receivedOn) };
}
