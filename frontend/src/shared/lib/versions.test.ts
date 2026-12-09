import { versionState } from './versions';

describe('versionState', () => {
  const period = { validFrom: '2026-12-01', validTo: '2026-12-31' };

  it('границы периода включительно', () => {
    expect(versionState(period, '2026-12-01')).toBe('current');
    expect(versionState(period, '2026-12-31')).toBe('current');
  });

  it('до начала — будущая, после конца — завершена', () => {
    expect(versionState(period, '2026-11-30')).toBe('future');
    expect(versionState(period, '2027-01-01')).toBe('ended');
  });

  it('без даты окончания действует бессрочно', () => {
    expect(
      versionState({ validFrom: '2026-01-01', validTo: null }, '2030-05-05'),
    ).toBe('current');
  });
});
