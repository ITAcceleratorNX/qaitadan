import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { PrivateFiles } from '../../../platform/files/private-files';
import { SalesFacade } from '../../sales';
import { ContractRepository } from './contract.repository';

export interface UploadDocument {
  fileName: string;
  base64: string;
  type: string;
  dealId?: string;
  proposalId?: string;
  contractVersionId?: string;
}
@Injectable()
export class DocumentFiles {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly files: PrivateFiles,
    private readonly sales: SalesFacade,
    private readonly contracts: ContractRepository,
  ) {}
  async upload(access: AccessContext, fields: UploadDocument) {
    const file = await this.files.validate(fields.fileName, fields.base64);
    if (fields.type === 'SIGNED' && file.mimeType !== 'application/pdf')
      throw new DomainError('DOCUMENT_FILE_INVALID');
    return this.txHost.withTransaction(async () => {
      const binding = await this.authorizeUpload(access, fields);
      return this.files.save(fields.fileName, file, binding);
    });
  }
  async list(access: AccessContext, dealId: string, page: PageRequest) {
    const deal = await this.sales.readDeal(
      access,
      dealId,
      access.can(P.DEAL_READ) ? P.DEAL_READ : P.CONTRACT_READ,
    );
    const matches = { RESPONSIBLE: deal.responsibleUserId === access.userId };
    const types: string[] = [];
    if (access.allows(P.DEAL_READ, deal.directionId, matches))
      types.push('PROPOSAL', 'CONFIRMATION');
    if (access.allows(P.CONTRACT_READ, deal.directionId, matches))
      types.push('CONTRACT_DRAFT', 'APPENDIX', 'SIGNED', 'COMMENT');
    const rows = await this.txHost.tx.document.findMany({
      where: { dealId, type: { in: types }, content: { isNot: null } },
      include: { content: { select: { proposalId: true } } },
      orderBy: { uploadedAt: 'desc' },
      ...pageWindow(page),
    });
    const items = rows.map(
      ({
        id,
        fileName,
        type,
        mimeType,
        sizeBytes,
        uploadedAt,
        contractVersionId,
        content,
      }) => ({
        id,
        fileName,
        type,
        mimeType,
        sizeBytes,
        uploadedAt,
        contractVersionId,
        proposalId: content?.proposalId ?? null,
      }),
    );
    const total = await this.txHost.tx.document.count({
      where: { dealId, type: { in: types }, content: { isNot: null } },
    });
    return toPage(items, total, page);
  }
  async download(access: AccessContext, id: string) {
    const file = await this.files.get(id);
    if (file.type === 'TEMPLATE') {
      if (!access.can(P.DOCUMENT_TEMPLATES_READ))
        throw new DomainError('FORBIDDEN');
    } else {
      if (!file.dealId) throw new DomainError('NOT_FOUND');
      await this.sales.readDeal(
        access,
        file.dealId,
        ['PROPOSAL', 'CONFIRMATION'].includes(file.type)
          ? P.DEAL_READ
          : P.CONTRACT_READ,
      );
    }
    return {
      fileName: file.fileName,
      mimeType: file.mimeType ?? 'application/octet-stream',
      base64: Buffer.from(file.content.bytes).toString('base64'),
    };
  }
  private async authorizeUpload(access: AccessContext, fields: UploadDocument) {
    if (fields.type === 'TEMPLATE') {
      if (!access.can(P.DOCUMENT_TEMPLATES_WRITE))
        throw new DomainError('FORBIDDEN');
      if (fields.dealId || fields.proposalId || fields.contractVersionId)
        throw new DomainError('DOCUMENT_BINDING_INVALID');
      return { type: fields.type };
    }
    const salesFile = ['PROPOSAL', 'CONFIRMATION'].includes(fields.type);
    if (!fields.dealId) throw new DomainError('DOCUMENT_BINDING_INVALID');
    const permission = salesFile
      ? P.DEAL_WRITE
      : fields.type === 'SIGNED'
        ? P.CONTRACT_SIGN
        : P.CONTRACT_WRITE;
    const deal = await this.sales.claimDeal(access, fields.dealId, permission);
    if (salesFile) {
      if (
        deal.status !== 'OPEN' ||
        !fields.proposalId ||
        fields.contractVersionId
      )
        throw new DomainError('DOCUMENT_BINDING_INVALID');
      const proposal = await this.txHost.tx.proposal.findFirst({
        where: {
          id: fields.proposalId,
          dealId: deal.id,
          kind: { not: 'CALCULATION' },
        },
      });
      if (
        !proposal ||
        (fields.type === 'PROPOSAL' && proposal.status !== 'DRAFT') ||
        (fields.type === 'CONFIRMATION' &&
          (deal.stage !== 'FINAL_PROPOSAL' || proposal.status !== 'SENT'))
      )
        throw new DomainError('DOCUMENT_BINDING_INVALID');
      return { type: fields.type, dealId: deal.id, proposalId: proposal.id };
    }
    if (!fields.contractVersionId || fields.proposalId)
      throw new DomainError('DOCUMENT_BINDING_INVALID');
    const version = await this.contracts.getVersion(
      access,
      fields.contractVersionId,
      permission,
    );
    if (version.dealId !== deal.id || version.contract.signedOn)
      throw new DomainError('DOCUMENT_BINDING_INVALID');
    if (
      (['CONTRACT_DRAFT', 'APPENDIX'].includes(fields.type) &&
        version.status !== 'DRAFT') ||
      (fields.type === 'SIGNED' && version.status !== 'APPROVED')
    )
      throw new DomainError('DOCUMENT_BINDING_INVALID');
    return {
      type: fields.type,
      dealId: deal.id,
      contractId: version.contractId,
      contractVersionId: version.id,
    };
  }
}
