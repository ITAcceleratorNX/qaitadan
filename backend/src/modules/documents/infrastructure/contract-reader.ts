import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { Prisma } from '@prisma/client';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../platform/http/page';
import type { ContractFilter } from '../application/contracts.types';
import {
  CONTRACT_INCLUDE,
  VERSION_INCLUDE,
  toContract,
  toVersion,
} from './contract-mapping';
import { contractDealsInScope, contractsInScope } from './contract-scope';

@Injectable()
export class ContractReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async list(access: AccessContext, filter: ContractFilter) {
    const q = searchFilter(filter.q);
    const where: Prisma.ContractWhereInput = {
      AND: [
        contractsInScope(access, P.CONTRACT_SCOPE_READ),
        { dealId: filter.dealId, status: filter.status, kind: filter.kind },
        filter.clientId
          ? {
              AND: [
                { clientId: filter.clientId },
                contractsInScope(access, P.CONTRACT_READ),
              ],
            }
          : {},
        filter.directionId ? { deal: { directionId: filter.directionId } } : {},
        q
          ? {
              OR: [
                { number: q },
                {
                  AND: [
                    { title: q },
                    contractsInScope(access, P.CONTRACT_READ),
                  ],
                },
              ],
            }
          : {},
      ],
    };
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.contract.findMany({
        where,
        include: CONTRACT_INCLUDE,
        orderBy: [{ number: 'asc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      db.contract.count({ where }),
    ]);
    return toPage(rows.map(toContract), total, filter);
  }
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.contract.findFirst({
      where: { AND: [{ id }, contractsInScope(access, permission)] },
      include: CONTRACT_INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toContract(row);
  }
  async getVersion(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.contractVersion.findFirst({
      where: { id, contract: contractsInScope(access, permission) },
      include: VERSION_INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toVersion(row);
  }
  async versions(access: AccessContext, contractId: string, page: PageRequest) {
    await this.get(access, contractId, P.CONTRACT_SCOPE_READ);
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.contractVersion.findMany({
        where: { contractId },
        include: VERSION_INCLUDE,
        orderBy: { versionNo: 'desc' },
        ...pageWindow(page),
      }),
      db.contractVersion.count({ where: { contractId } }),
    ]);
    return toPage(rows.map(toVersion), total, page);
  }
  async approvals(access: AccessContext, versionId: string, page: PageRequest) {
    await this.getVersion(access, versionId, P.CONTRACT_READ);
    const db = this.txHost.tx;
    const where = { contractVersionId: versionId };
    const [rows, total] = await Promise.all([
      db.contractApproval.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.contractApproval.count({ where }),
    ]);
    return toPage(rows, total, page);
  }
  async documents(access: AccessContext, page: PageRequest) {
    const scope = contractDealsInScope(access, P.CONTRACT_READ);
    const contexts = [
      { deal: scope },
      { contract: { deal: scope } },
      { contractVersion: { contract: { deal: scope } } },
    ] as const;
    const where: Prisma.DocumentWhereInput = {
      AND: [
        { OR: [...contexts] },
        { OR: [{ clientId: null }, { client: { deals: { some: scope } } }] },
        // До PR-5 нет модели области проекта: такая дополнительная связь закрывает файл.
        { projectId: null },
        { OR: [{ dealId: null }, contexts[0]] },
        { OR: [{ contractId: null }, contexts[1]] },
        { OR: [{ contractVersionId: null }, contexts[2]] },
      ],
    };
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.document.findMany({
        where,
        select: {
          id: true,
          type: true,
          fileName: true,
          storageKey: true,
          mimeType: true,
          sizeBytes: true,
          uploadedAt: true,
          createdAt: true,
          dealId: true,
          contractId: true,
          contractVersionId: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.document.count({ where }),
    ]);
    return toPage(rows, total, page);
  }
}
