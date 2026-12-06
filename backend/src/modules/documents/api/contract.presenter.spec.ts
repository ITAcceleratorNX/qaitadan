import { assignmentOf } from '../../../../test/support/access';
import { AccessContext } from '../../../access/policy';
import type {
  ContractHead,
  ContractSnapshot,
  VersionRecord,
} from '../application/contracts.types';
import {
  presentContract,
  presentSnapshot,
  presentVersion,
} from './contract.presenter';

const at = new Date('2026-12-01T08:00:00Z');
const head: ContractHead = {
  id: 'contract',
  dealId: 'deal',
  clientId: 'client',
  directionId: 'adwave',
  responsibleUserId: 'me',
  number: 'ADW-2026-0001',
  title: 'Закрытое название',
  kind: 'CONTRACT',
  parentContractId: null,
  appendixNo: null,
  status: 'ON_APPROVAL',
  currentVersionId: 'version',
  signedOn: null,
  signedById: null,
  signedDocumentUrl: null,
  version: 3,
  createdById: 'operator',
  updatedById: 'operator',
  createdAt: at,
  updatedAt: at,
};
const snapshot: ContractSnapshot = {
  id: 'version',
  contractId: 'contract',
  dealId: 'deal',
  versionNo: 1,
  status: 'APPROVED',
  sourceProposalId: 'proposal',
  currency: 'USD',
  fxRate: '2',
  fxRateDate: '2026-12-01',
  amount: '100.00',
  discountAmount: '0.00',
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  periodLength: 1,
  periodUnit: 'MONTH',
  externalUrl: 'https://files.test/contract.pdf',
  lockedAt: at,
  approvedAt: at,
  version: 3,
  createdById: 'operator',
  updatedById: 'operator',
  createdAt: at,
  updatedAt: at,
  items: [
    {
      id: 'line',
      lineNo: 1,
      source: 'MANUAL',
      name: 'Восемь роликов',
      billingType: 'MONTHLY',
      workUnitId: 'reels',
      volume: '8',
      quantity: '1',
      unitPrice: '100.00',
      totalPrice: '100.00',
    },
  ],
};
const mixed = new AccessContext(
  'me',
  [
    assignmentOf('SALES_HEAD', ['adwave']),
    assignmentOf('PERFORMER', ['qaitadan']),
  ],
  'employee',
);

describe('Наборы полей договора и его строк (Т3)', () => {
  it('полная карточка своей сделки, только контекст и объём в другом направлении', () => {
    const full = presentSnapshot(mixed, snapshot, head);
    expect(full).toMatchObject({
      amount: '100.00',
      amountKzt: '200.00',
      currency: 'USD',
    });
    const limited = presentSnapshot(mixed, snapshot, {
      ...head,
      directionId: 'qaitadan',
    });
    expect(limited).not.toHaveProperty('amount');
    expect(limited).not.toHaveProperty('currency');
    expect(limited).not.toHaveProperty('sourceProposalId');
    expect(limited).not.toHaveProperty('externalUrl');
    expect(limited.items[0]).toEqual({
      id: 'line',
      lineNo: 1,
      name: 'Восемь роликов',
      billingType: 'MONTHLY',
      workUnitId: 'reels',
      volume: '8',
      quantity: '1',
    });
  });
  it('чужая карточка не получает деньги от участия в другом проекте', () => {
    const limited = presentContract(mixed, {
      ...head,
      responsibleUserId: 'other',
      currentVersion: snapshot,
    });
    expect(limited).not.toHaveProperty('title');
    expect(limited).not.toHaveProperty('signedDocumentUrl');
    expect(limited.currentVersion).not.toHaveProperty('amount');
  });
  it('финансист читает полный договор, внутренний контекст доступа в ответ не попадает', () => {
    const finance = new AccessContext(
      'financier',
      [assignmentOf('FINANCIER', null)],
      null,
    );
    const record: VersionRecord = { ...snapshot, contract: head };
    const version = presentVersion(finance, record);
    expect(version).toHaveProperty('amount');
    expect(version).not.toHaveProperty('contract');
    expect(presentContract(finance, head)).not.toHaveProperty(
      'responsibleUserId',
    );
    expect(
      presentContract(finance, { ...head, currentVersion: null }),
    ).toHaveProperty('currentVersion', null);
  });
});
