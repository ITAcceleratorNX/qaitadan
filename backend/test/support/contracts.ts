import { seedDraftFiles, uploadDraftFiles, signedFile } from './document-files';
import { Role } from './roles';
import { Money } from '../../src/platform/money/money';
import type { TestApp } from './app';
import {
  createClient,
  createDeal,
  createProposal,
  createUser,
} from './factories';
import { type ApiClient, dataOf } from './http';

export interface ContractView {
  id: string;
  number: string;
  version: number;
  status: string;
  kind: string;
  dealId: string;
  currentVersionId: string | null;
  currentVersion: VersionView | null;
  parentContractId: string | null;
  appendixNo: number | null;
  signedOn: string | null;
  signedById: string | null;
  signedDocumentUrl: string | null;
}
export interface VersionView {
  id: string;
  contractId: string;
  version: number;
  versionNo: number;
  status: string;
  amount: string;
  amountKzt: string;
  currency: string;
  fxRate: string | null;
  fxRateDate: string | null;
  startsOn: string | null;
  endsOn: string | null;
  periodLength: number | null;
  periodUnit: string | null;
  items: {
    id: string;
    name: string;
    quantity: string;
    unitPrice: string;
    totalPrice: string;
    volume: string | null;
  }[];
}
export interface ReadyDealOptions {
  readonly ownerId?: string;
  readonly directionId?: string;
  readonly currency?: 'KZT' | 'USD';
}
/** Договоры начинают проверку с согласованного финального КП и этапа 1.8. */
export async function readyContractDeal(
  t: TestApp,
  options: ReadyDealOptions = {},
) {
  const responsibleUserId =
    options.ownerId ??
    (await createUser(t.prisma, { roles: [Role.SALES_HEAD] })).id;
  const directionId = options.directionId ?? t.directions.ADWAVE;
  const client = await createClient(t.prisma, {
    createdById: responsibleUserId,
  });
  const deal = await createDeal(t.prisma, {
    responsibleUserId,
    clientId: client.id,
    directionId,
    stage: 'CONTRACT_APPROVAL',
  });
  const currency = options.currency ?? 'KZT';
  const fxRate = currency === 'USD' ? '500.25' : null;
  const proposal = await createProposal(t.prisma, {
    dealId: deal.id,
    currency,
    fxRate,
    fxRateDate: currency === 'USD' ? new Date('2026-12-01') : null,
  });
  await t.prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      status: 'APPROVED',
      lockedAt: new Date('2026-12-01T08:00:00Z'),
      approvedAt: new Date('2026-12-01T08:00:00Z'),
      approvedById: responsibleUserId,
    },
  });
  await t.prisma.deal.update({
    where: { id: deal.id },
    data: {
      approvedProposalId: proposal.id,
      amount: Money.of(proposal.totalAmount.toString())
        .multiply(fxRate ?? '1')
        .toString(),
    },
  });
  return { client, deal, proposal, responsibleUserId, directionId };
}
export async function draftContract(
  t: TestApp,
  operator: ApiClient,
  options: ReadyDealOptions = {},
) {
  const ready = await readyContractDeal(t, options);
  const created = dataOf<{
    contract: ContractView;
    initialVersion: VersionView;
  }>(await operator.post('/contracts', { dealId: ready.deal.id }).expect(201));
  await t.prisma.contractVersion.update({
    where: { id: created.initialVersion.id },
    data: { startsOn: new Date('2026-12-01'), endsOn: new Date('2027-02-28') },
  });
  created.initialVersion.startsOn = '2026-12-01';
  created.initialVersion.endsOn = '2027-02-28';
  await seedDraftFiles(
    t,
    created.contract.id,
    created.initialVersion.id,
    ready.deal.id,
  );
  return {
    ...ready,
    contract: created.contract,
    version: created.initialVersion,
  };
}
export async function approveVersion(api: ApiClient, version: VersionView) {
  await uploadDraftFiles(api, version.id);
  const sent = dataOf<VersionView>(
    await api
      .post(`/contract-versions/${version.id}/submit`, {
        version: version.version,
      })
      .expect(200),
  );
  return dataOf<VersionView>(
    await api
      .post(`/contract-versions/${version.id}/approvals`, {
        version: sent.version,
        decision: 'APPROVED',
        bothPartiesAgreed: true,
      })
      .expect(200),
  );
}
export async function signApproved(api: ApiClient, id: string) {
  const current = dataOf<ContractView>(
    await api.get(`/contracts/${id}`).expect(200),
  );
  return dataOf<ContractView>(
    await api
      .post(`/contracts/${id}/sign`, {
        version: current.version,
        signedOn: '2026-12-01',
        signedDocumentId: await signedFile(api, id),
      })
      .expect(200),
  );
}
export interface LaunchView {
  state: 'NOT_REQUESTED' | 'PENDING' | 'FAILED' | 'SUCCEEDED';
  attempts: number;
  projectId: string | null;
  errorCode: string | null;
  canRetry: boolean;
}
/** Задание запуска проекта по подписанию основного договора (ADR-27). */
export async function launchOf(api: ApiClient, contractId: string) {
  return dataOf<LaunchView>(
    await api.get(`/contracts/${contractId}/launch`).expect(200),
  );
}
/** Проект, запущенный подписанием: `api` должен видеть проект (опер. директор). */
export async function launchedProjectId(api: ApiClient, contractId: string) {
  const launch = await launchOf(api, contractId);
  expect(launch).toMatchObject({ state: 'SUCCEEDED', errorCode: null });
  if (!launch.projectId) throw new Error('Project was not launched on signing');
  return launch.projectId;
}
export const CONTRACT_FIELDS = {
  currency: 'KZT',
  startsOn: '2026-12-01',
  endsOn: '2027-02-28',
  periodLength: 1,
  periodUnit: 'MONTH',
  items: [
    {
      source: 'MANUAL',
      name: 'Согласованный объём',
      billingType: 'MONTHLY',
      quantity: '2',
      unitPrice: '75000.25',
    },
  ],
};
