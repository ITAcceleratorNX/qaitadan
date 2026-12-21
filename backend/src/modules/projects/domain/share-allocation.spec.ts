import { DomainError } from '../../../platform/errors/domain-error';
import { assertShare, assertShareFits, freeShares } from './share-allocation';

const fail = (run: () => void) => {
  try {
    run();
  } catch (error) {
    return error as DomainError;
  }
  throw new Error('expected an error');
};

describe('Доли участия по роли', () => {
  it('отклоняет 60 % + 50 % на одни даты и называет интервал и свободную долю', () => {
    const error = fail(() => {
      assertShareFits([{ from: '2026-11-10', to: '2026-12-10', share: '60' }], {
        from: '2026-11-10',
        to: '2026-12-10',
        share: '50',
      });
    });
    expect(error.code).toBe('ASSIGNMENT_SHARE_EXCEEDED');
    expect(error.details).toMatchObject({
      from: '2026-11-10',
      to: '2026-12-09',
      available: '40',
    });
  });
  it('считает долю по дням: превышение только на пересечении', () => {
    const error = fail(() => {
      assertShareFits(
        [
          { from: '2026-11-10', to: '2026-11-25', share: '100' },
          { from: '2026-11-25', to: '2026-12-02', share: '60' },
        ],
        { from: '2026-11-25', to: null, share: '50' },
      );
    });
    expect(error.details).toMatchObject({
      from: '2026-11-25',
      to: '2026-12-01',
      available: '40',
    });
    expect(() => {
      assertShareFits(
        [{ from: '2026-11-10', to: '2026-11-25', share: '100' }],
        {
          from: '2026-11-25',
          to: null,
          share: '100',
        },
      );
    }).not.toThrow();
  });
  it('показывает свободную долю при недораспределении', () => {
    expect(
      freeShares(
        [{ from: '2026-11-25', to: '2026-12-02', share: '50' }],
        '2026-11-10',
        '2026-12-10',
      ).map((r) => [r.from, r.to, r.free.toFixed()]),
    ).toEqual([
      ['2026-11-10', '2026-11-25', '100'],
      ['2026-11-25', '2026-12-02', '50'],
      ['2026-12-02', '2026-12-10', '100'],
    ]);
  });
  it.each(['0', '100.0001', '101', '-5', '33.33333', '1e2'])(
    'отклоняет долю %s без округления',
    (share) => {
      expect(
        fail(() => {
          assertShare(share);
        }).code,
      ).toBe('ASSIGNMENT_SHARE_INVALID');
    },
  );
  it.each(['0.0001', '33.3333', '100', '100.00'])(
    'принимает долю %s',
    (share) => {
      expect(() => {
        assertShare(share);
      }).not.toThrow();
    },
  );
});
