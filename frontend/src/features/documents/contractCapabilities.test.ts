import type {
  ContractResponse,
  ContractVersionResponse,
  TemplateResponse,
} from '../../shared/api/schema';
import { contractCapabilities } from './contractCapabilities';
import { availableTemplates } from './documentRules';

const head = {
  status: 'ON_APPROVAL',
  currentVersionId: 'latest',
} as ContractResponse;
const version = (status: ContractVersionResponse['status'], id = 'latest') =>
  ({
    id,
    status,
    currency: 'KZT',
    startsOn: '2026-12-10',
    endsOn: '2027-01-10',
    items: [],
  }) as unknown as ContractVersionResponse;
const all = () => true;

describe('Действия редакции договора', () => {
  it.each([
    'DRAFT',
    'ON_APPROVAL',
    'APPROVED',
    'REJECTED',
    'SUPERSEDED',
  ] as const)(
    'историческая редакция %s не предлагает изменения или загрузку',
    (status) => {
      const c = contractCapabilities(
        head,
        version(status, 'old'),
        'latest',
        all,
      );
      expect([c.terms, c.submit, c.review, c.revise, c.decide, c.sign]).toEqual(
        [false, false, false, false, false, false],
      );
      expect(c.uploadTypes).toEqual([]);
    },
  );
  it.each(['SIGNED', 'COMPLETED', 'TERMINATED'] as const)(
    'завершённый договор %s не предлагает изменения',
    (status) => {
      const c = contractCapabilities(
        { ...head, status },
        version('APPROVED'),
        'latest',
        all,
      );
      expect([c.review, c.revise, c.decide, c.sign, c.number]).toEqual([
        false,
        false,
        false,
        false,
        false,
      ]);
      expect(c.uploadTypes).toEqual([]);
    },
  );
  it('подписать можно только последнюю согласованную редакцию', () => {
    expect(
      contractCapabilities(head, version('APPROVED'), 'latest', all).sign,
    ).toBe(true);
    const c = contractCapabilities(head, version('APPROVED'), 'new-draft', all);
    expect(c.sign).toBe(false);
    expect(c.uploadTypes).not.toContain('SIGNED');
  });
  it('у согласующего нет загрузки подписанного комплекта', () => {
    const c = contractCapabilities(
      head,
      version('ON_APPROVAL'),
      'latest',
      (p) => p === 'contract.approve',
    );
    expect(c.decide).toBe(true);
    expect(c.uploadTypes).toEqual([]);
    expect(c.sign).toBe(false);
  });
});

it('для нового выбора исключает будущие, истёкшие и архивные шаблоны, сохраняя уже выбранный', () => {
  const templates = [
    {
      id: 'valid',
      isActive: true,
      validFrom: '2026-12-01',
      validTo: '2026-12-10',
    },
    {
      id: 'expired',
      isActive: true,
      validFrom: '2026-11-01',
      validTo: '2026-12-09',
    },
    { id: 'future', isActive: true, validFrom: '2026-12-11', validTo: null },
    { id: 'archive', isActive: false, validFrom: '2026-11-01', validTo: null },
  ] as TemplateResponse[];
  expect(
    availableTemplates(templates, null, '2026-12-10').map((t) => t.id),
  ).toEqual(['valid']);
  expect(
    availableTemplates(templates, 'expired', '2026-12-10').map((t) => t.id),
  ).toEqual(['valid', 'expired']);
});
