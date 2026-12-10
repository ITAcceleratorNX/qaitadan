import { DomainError } from '../../../platform/errors/domain-error';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
  type RoleRef,
} from '../../../access/policy';
import { type PageRequest } from '../../../platform/http/page';
import { claimVersion } from '../../../platform/records';
import { businessDateToUtc } from '../../../platform/time/business-date';
import { ContractRepository } from '../application/contract.repository';
import type {
  ContractChange,
  ContractDecision,
  ContractFilter,
  ContractHead,
  NewVersionSnapshot,
} from '../application/contracts.types';
import type { ContractKind, VersionStatus } from '../domain/contract-policy';
import {
  HEAD_INCLUDE,
  VERSION_INCLUDE,
  toHead,
  toVersion,
  versionData,
} from './contract-mapping';
import { ContractReader } from './contract-reader';
import { contractsInScope } from './contract-scope';

@Injectable()
export class PrismaContractRepository extends ContractRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly reader: ContractReader,
  ) {
    super();
  }
  list(access: AccessContext, filter: ContractFilter) {
    return this.reader.list(access, filter);
  }
  get(access: AccessContext, id: string, permission: Permission) {
    return this.reader.get(access, id, permission);
  }
  getVersion(access: AccessContext, id: string, permission: Permission) {
    return this.reader.getVersion(access, id, permission);
  }
  versions(access: AccessContext, id: string, page: PageRequest) {
    return this.reader.versions(access, id, page);
  }
  approvals(access: AccessContext, id: string, page: PageRequest) {
    return this.reader.approvals(access, id, page);
  }
  awaitingLaunch(
    access: AccessContext,
    permission: Permission,
    page: PageRequest,
  ) {
    return this.reader.awaitingLaunch(access, permission, page);
  }
  documents(access: AccessContext, page: PageRequest) {
    return this.reader.documents(access, page);
  }
  async signedForDeal(
    access: AccessContext,
    dealId: string,
    permission: Permission,
  ) {
    const row = await this.txHost.tx.contract.findFirst({
      where: {
        AND: [
          { dealId, kind: 'CONTRACT', status: 'SIGNED' },
          contractsInScope(access, permission),
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (!row) throw new DomainError('PROJECT_SIGNED_CONTRACT_REQUIRED');
    return this.get(access, row.id, permission);
  }

  async claim(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ) {
    const db = this.txHost.tx;
    const scope = contractsInScope(access, permission);
    await claimVersion(
      {
        updateMany: ({ where, data }) =>
          db.contract.updateMany({ where: { AND: [where, scope] }, data }),
        count: ({ where }) =>
          db.contract.count({ where: { AND: [where, scope] } }),
      },
      id,
      version,
    );
  }
  async claimVersion(id: string, version: number) {
    await claimVersion(this.txHost.tx.contractVersion, id, version);
  }
  async create(
    actorId: string,
    fields: {
      dealId: string;
      clientId: string;
      kind: ContractKind;
      number: string;
      title?: string | null;
      parentContractId?: string | null;
      appendixNo?: number;
    },
  ) {
    return toHead(
      await this.txHost.tx.contract.create({
        data: { ...fields, createdById: actorId, updatedById: actorId },
        include: HEAD_INCLUDE,
      }),
    );
  }
  async save(id: string, actorId: string, fields: ContractChange) {
    return toHead(
      await this.txHost.tx.contract.update({
        where: { id },
        data: {
          ...fields,
          signedOn: fields.signedOn && businessDateToUtc(fields.signedOn),
          updatedById: actorId,
        },
        include: HEAD_INCLUDE,
      }),
    );
  }
  async nextAppendixNo(parentId: string) {
    const last = await this.txHost.tx.contract.aggregate({
      where: { parentContractId: parentId },
      _max: { appendixNo: true },
    });
    return (last._max.appendixNo ?? 0) + 1;
  }
  async createVersion(
    contract: ContractHead,
    actorId: string,
    snapshot: NewVersionSnapshot,
  ) {
    const db = this.txHost.tx;
    const last = await db.contractVersion.aggregate({
      where: { contractId: contract.id },
      _max: { versionNo: true },
    });
    return toVersion(
      await db.contractVersion.create({
        data: {
          ...versionData(snapshot),
          contractId: contract.id,
          dealId: contract.dealId,
          versionNo: (last._max.versionNo ?? 0) + 1,
          createdById: actorId,
          updatedById: actorId,
        },
        include: VERSION_INCLUDE,
      }),
    );
  }
  async lastVersion(
    access: AccessContext,
    contractId: string,
    permission: Permission = P.CONTRACT_WRITE,
  ) {
    const last = await this.txHost.tx.contractVersion.findFirstOrThrow({
      where: { contractId },
      orderBy: { versionNo: 'desc' },
      select: { id: true },
    });
    return this.getVersion(access, last.id, permission);
  }
  async replaceVersion(
    id: string,
    actorId: string,
    snapshot: NewVersionSnapshot,
  ) {
    await this.txHost.tx.contractItem.deleteMany({
      where: { contractVersionId: id },
    });
    return toVersion(
      await this.txHost.tx.contractVersion.update({
        where: { id },
        data: { ...versionData(snapshot), updatedById: actorId },
        include: VERSION_INCLUDE,
      }),
    );
  }
  async setVersionStatus(
    id: string,
    actorId: string,
    status: VersionStatus,
    at: Date,
  ) {
    await this.txHost.tx.contractVersion.update({
      where: { id },
      data: {
        status,
        updatedById: actorId,
        lockedAt: status === 'ON_APPROVAL' ? at : undefined,
        approvedAt: status === 'APPROVED' ? at : undefined,
      },
    });
  }
  async recordDecision(
    id: string,
    actorId: string,
    role: RoleRef,
    decision: ContractDecision,
    at: Date,
  ) {
    return this.txHost.tx.contractApproval.create({
      data: {
        contractVersionId: id,
        approverUserId: actorId,
        approverRoleId: role.id,
        approverRoleName: role.name,
        decision: decision.decision,
        comment: decision.comment,
        decidedAt: at,
      },
    });
  }
  async unsignedForDeal(access: AccessContext, dealId: string) {
    const rows = await this.txHost.tx.contract.findMany({
      where: {
        AND: [
          { dealId, status: { in: ['DRAFT', 'ON_APPROVAL'] } },
          contractsInScope(access, P.DEAL_WRITE),
        ],
      },
      include: HEAD_INCLUDE,
      orderBy: { id: 'asc' },
    });
    return rows.map(toHead);
  }
  async hasSignedForDeal(dealId: string) {
    return (
      (await this.txHost.tx.contract.count({
        where: { dealId, signedOn: { not: null } },
      })) > 0
    );
  }
}
