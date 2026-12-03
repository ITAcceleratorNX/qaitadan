import { DomainError } from '../../../platform/errors/domain-error';
import {
  appendixNumber,
  assertCanCreateVersion,
  assertCanSign,
  assertCreation,
  assertDecision,
  assertDraft,
  assertUnsigned,
  type ContractState,
} from './contract-policy';
const draft: ContractState = { kind: 'CONTRACT', status: 'DRAFT' };
const deal = { status: 'OPEN', stage: 'CONTRACT_APPROVAL' };
const parent = {
  kind: 'CONTRACT' as const,
  status: 'SIGNED' as const,
  dealId: 'deal',
};

describe('Состояния договора и версии', () => {
  it('изменять можно только неподписанный договор', () => {
    expect(() => {
      assertUnsigned(draft);
    }).not.toThrow();
    expect(() => {
      assertUnsigned({ ...draft, status: 'ON_APPROVAL' });
    }).not.toThrow();
    for (const status of ['SIGNED', 'COMPLETED', 'TERMINATED'] as const)
      expect(() => {
        assertUnsigned({ ...draft, status });
      }).toThrow();
    expect(() => {
      assertDraft('DRAFT');
    }).not.toThrow();
    expect(() => {
      assertDraft('APPROVED');
    }).toThrow(new DomainError('CONTRACT_VERSION_LOCKED'));
  });
  it('договор создаётся на 1.8, приложение — к подписанному основному договору своей сделки', () => {
    expect(() => {
      assertCreation('CONTRACT', deal, null, 'deal');
    }).not.toThrow();
    expect(() => {
      assertCreation(
        'CONTRACT',
        { ...deal, stage: 'FINAL_PROPOSAL' },
        null,
        'deal',
      );
    }).toThrow();
    expect(() => {
      assertCreation('CONTRACT', { ...deal, status: 'WON' }, null, 'deal');
    }).toThrow();
    expect(() => {
      assertCreation('CONTRACT', deal, parent, 'deal');
    }).toThrow();
    expect(() => {
      assertCreation(
        'APPENDIX',
        { status: 'WON', stage: 'CONTRACT_SIGNED' },
        parent,
        'deal',
      );
    }).not.toThrow();
    for (const invalid of [
      null,
      { ...parent, kind: 'APPENDIX' as const },
      { ...parent, status: 'DRAFT' as const },
      { ...parent, dealId: 'other' },
    ]) {
      expect(() => {
        assertCreation(
          'APPENDIX',
          { status: 'WON', stage: 'CONTRACT_SIGNED' },
          invalid,
          'deal',
        );
      }).toThrow();
    }
    expect(() => {
      assertCreation('APPENDIX', deal, parent, 'deal');
    }).toThrow();
  });
  it('решение только по переданной версии; отклонение требует непустой причины', () => {
    expect(() => {
      assertDecision('ON_APPROVAL', 'APPROVED');
    }).not.toThrow();
    expect(() => {
      assertDecision('ON_APPROVAL', 'REJECTED', 'Доработать');
    }).not.toThrow();
    expect(() => {
      assertDecision('DRAFT', 'APPROVED');
    }).toThrow();
    for (const comment of [null, undefined, ' '])
      expect(() => {
        assertDecision('ON_APPROVAL', 'REJECTED', comment);
      }).toThrow();
  });
  it('подписание требует согласованной актуальной версии и этапа согласования', () => {
    expect(() => {
      assertCanSign(
        { ...draft, status: 'ON_APPROVAL' },
        { status: 'APPROVED' },
      );
    }).not.toThrow();
    expect(() => {
      assertCanSign(draft, { status: 'APPROVED' });
    }).toThrow();
    expect(() => {
      assertCanSign({ ...draft, status: 'ON_APPROVAL' }, null);
    }).toThrow();
    expect(() => {
      assertCanSign(
        { ...draft, status: 'ON_APPROVAL' },
        { status: 'ON_APPROVAL' },
      );
    }).toThrow();
  });
  it('новая версия создаётся после решения по прежней', () => {
    for (const status of ['APPROVED', 'REJECTED'] as const)
      expect(() => {
        assertCanCreateVersion(status);
      }).not.toThrow();
    for (const status of ['DRAFT', 'ON_APPROVAL', 'SUPERSEDED'] as const)
      expect(() => {
        assertCanCreateVersion(status);
      }).toThrow();
  });
  it('номер приложения включает родительский, предел колонки проверяется до записи', () => {
    expect(appendixNumber('ADW-2026-0001', 2)).toBe('ADW-2026-0001/2');
    expect(() => appendixNumber('A'.repeat(100), 1)).toThrow(
      new DomainError('CONTRACT_NUMBER_TOO_LONG'),
    );
  });
});
