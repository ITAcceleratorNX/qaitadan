import { ContractVolumes } from './contract-volumes';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { Prisma } from '@prisma/client';
import {
  type AccessContext,
  P,
  type Permission,
  projectsInScope,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../platform/http/page';
import type {
  ContractFilter,
  ContractRecord,
  ContractSnapshot,
} from '../application/contracts.types';
import {
  CONTRACT_INCLUDE,
  VERSION_INCLUDE,
  toContract,
  toVersion,
} from './contract-mapping';
import { contractDealsInScope, contractsInScope } from './contract-scope';

/** Поля журнала решений для ответа API: ContractApprovalRecord. */
const APPROVAL_SELECT = {
  id: true,
  contractVersionId: true,
  approverUserId: true,
  approverRoleId: true,
  approverRoleName: true,
  decision: true,
  comment: true,
  decidedAt: true,
  createdAt: true,
} satisfies Prisma.ContractApprovalSelect;

/** Текущая версия договора с объёмами из снимка (ContractVolumes). */
function withSnapshot(
  head: ContractRecord,
  snapshots: ReadonlyMap<string, ContractSnapshot>,
): ContractRecord {
  return {
    ...head,
    currentVersion: head.currentVersion
      ? (snapshots.get(head.currentVersion.id) ?? head.currentVersion)
      : null,
  };
}

@Injectable()
export class ContractReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly volumes: ContractVolumes,
  ) {}
  async list(access: AccessContext, filter: ContractFilter) {
    const where = contractListWhere(access, filter);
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
    const contracts = rows.map(toContract);
    const snapshots = await this.volumes.project(
      access,
      contracts.flatMap((head) =>
        head.currentVersion ? [{ head, snapshot: head.currentVersion }] : [],
      ),
    );
    return toPage(
      contracts.map((head) => withSnapshot(head, snapshots)),
      total,
      filter,
    );
  }
  /**
   * Подписанные основные договоры выигранных сделок, по которым проекта ещё нет
   * (ADR-27, «Ожидают запуска»): список выводится из данных, очереди нет.
   */
  async awaitingLaunch(
    access: AccessContext,
    permission: Permission,
    page: PageRequest,
  ) {
    const where = {
      AND: [
        {
          kind: 'CONTRACT' as const,
          status: 'SIGNED' as const,
          deal: { status: 'WON' as const, projects: { none: {} } },
        },
        contractsInScope(access, permission),
      ],
    };
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.contract.findMany({
        where,
        include: {
          ...CONTRACT_INCLUDE,
          deal: {
            select: {
              ...CONTRACT_INCLUDE.deal.select,
              number: true,
              title: true,
              client: { select: { name: true } },
            },
          },
        },
        orderBy: [{ signedOn: 'asc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.contract.count({ where }),
    ]);
    // toHead раскладывает поля сделки в договор: подписи сделки туда не передаются
    const launches = rows.map(({ deal, ...row }) => ({
      contract: toContract({
        ...row,
        deal: {
          responsibleUserId: deal.responsibleUserId,
          directionId: deal.directionId,
        },
      }),
      dealNumber: deal.number,
      dealTitle: deal.title,
      clientName: deal.client.name,
    }));
    const contracts = launches.map(({ contract }) => contract);
    const snapshots = await this.volumes.project(
      access,
      contracts.flatMap((head) =>
        head.currentVersion ? [{ head, snapshot: head.currentVersion }] : [],
      ),
    );
    return toPage(
      launches.map((launch) => ({
        ...launch,
        contract: withSnapshot(launch.contract, snapshots),
      })),
      total,
      page,
    );
  }
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.contract.findFirst({
      where: { AND: [{ id }, contractsInScope(access, permission)] },
      include: CONTRACT_INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    const head = toContract(row);
    if (!head.currentVersion) return head;
    const snapshots = await this.volumes.project(access, [
      { head, snapshot: head.currentVersion },
    ]);
    return {
      ...head,
      currentVersion:
        snapshots.get(head.currentVersion.id) ?? head.currentVersion,
    };
  }
  async getVersion(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.contractVersion.findFirst({
      where: { id, contract: contractsInScope(access, permission) },
      include: VERSION_INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    const current = toVersion(row);
    const snapshots = await this.volumes.project(access, [
      { head: current.contract, snapshot: current },
    ]);
    return { ...current, ...snapshots.get(current.id) };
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
    const versions = rows.map(toVersion);
    const snapshots = await this.volumes.project(
      access,
      versions.map((snapshot) => ({ snapshot, head: snapshot.contract })),
    );
    return toPage(
      versions.map((v) => ({ ...v, ...snapshots.get(v.id) })),
      total,
      page,
    );
  }
  async approvals(access: AccessContext, versionId: string, page: PageRequest) {
    await this.getVersion(access, versionId, P.CONTRACT_READ);
    const db = this.txHost.tx;
    const where = { contractVersionId: versionId };
    const [rows, total] = await Promise.all([
      db.contractApproval.findMany({
        where,
        select: APPROVAL_SELECT,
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
        {
          OR: [
            { projectId: null },
            { project: projectsInScope(access, P.PROJECT_READ) },
          ],
        },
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

function contractListWhere(
  access: AccessContext,
  filter: ContractFilter,
): Prisma.ContractWhereInput {
  const q = searchFilter(filter.q);
  return {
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
                AND: [{ title: q }, contractsInScope(access, P.CONTRACT_READ)],
              },
            ],
          }
        : {},
    ],
  };
}
