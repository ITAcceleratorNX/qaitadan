import { assignmentOf } from '../../../../test/support/access';
import { AccessContext } from '../../../access/policy';
import type { ClientRecord } from '../application/client-record';
import type { DealRecord } from '../application/sales.types';
import { presentClient } from './client.presenter';
import { presentDeal } from './deal.presenter';

const ME = 'me';
const DIR = 'direction';
const access = new AccessContext(
  ME,
  [assignmentOf('SALES_HEAD', [DIR]), assignmentOf('FINANCIER', null)],
  null,
);
const instant = new Date('2026-12-01T08:00:00Z');
const deal: DealRecord = {
  id: 'deal',
  number: 1,
  title: 'Закрытые данные',
  clientId: 'client',
  contactId: 'contact',
  responsibleUserId: ME,
  directionId: DIR,
  stage: 'NEW_LEAD',
  status: 'OPEN',
  amount: '100.00',
  expectedCloseOn: null,
  lostReasonId: null,
  lostComment: null,
  lostAt: null,
  wonAt: null,
  approvedProposalId: null,
  version: 1,
  createdAt: instant,
  updatedAt: instant,
};
const client: ClientRecord = {
  id: 'client',
  name: 'Компания',
  type: 'LEGAL_ENTITY',
  legalName: 'Юр. название',
  binIin: null,
  requisites: { bankName: 'Банк' },
  notes: 'Заметка',
  isActive: true,
  version: 1,
  createdById: ME,
  updatedById: ME,
  createdAt: instant,
  updatedAt: instant,
  deals: [{ responsibleUserId: ME, directionId: DIR }],
  _count: { deals: 5 },
};

describe('Presenters продаж: поля проверяются для каждой записи', () => {
  it('РОП + финансист видит свою карточку; чужие поля и поля другого направления не выходят', () => {
    expect(presentDeal(access, deal)).toHaveProperty('title');
    const expected = {
      id: 'deal',
      number: 1,
      amount: '100.00',
      currency: 'KZT',
    };
    expect(
      presentDeal(access, { ...deal, responsibleUserId: 'other' }),
    ).toEqual(expected);
    expect(
      presentDeal(access, { ...deal, directionId: 'other-direction' }),
    ).toEqual(expected);
  });
  it('финансист получает только реквизиты чужого клиента; служебные данные и связи скрыты', () => {
    expect(presentClient(access, client)).toHaveProperty('notes');
    const foreign = presentClient(access, {
      ...client,
      deals: [],
      createdById: 'other',
    });
    expect(foreign).toEqual({
      id: 'client',
      name: 'Компания',
      type: 'LEGAL_ENTITY',
      legalName: 'Юр. название',
      binIin: null,
      requisites: { bankName: 'Банк' },
    });
  });
  it('создатель не сохраняет доступ к полной карточке после передачи всех сделок', () => {
    const hidden = presentClient(access, { ...client, deals: [] });
    expect(hidden).not.toHaveProperty('notes');
    expect(
      presentClient(access, { ...client, deals: [], _count: { deals: 0 } }),
    ).toHaveProperty('notes');
  });
  it('минимальный набор клиента не раскрывает реквизиты, заметки и version', () => {
    const minimal = new AccessContext(
      'executor',
      [assignmentOf('PERFORMER', [DIR])],
      'employee',
    );
    expect(presentClient(minimal, client)).toEqual({
      id: 'client',
      name: 'Компания',
    });
  });
});
