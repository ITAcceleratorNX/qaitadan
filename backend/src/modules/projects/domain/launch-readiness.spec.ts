import { assessLaunchReadiness, launchStart } from './launch-readiness';

const ready = {
  signedOn: '2026-12-10',
  version: {
    startsOn: null,
    endsOn: null,
    periodLength: 3,
    periodUnit: 'MONTH' as const,
    items: [{ id: 'i1', workUnitId: 'u1', volume: '10' }],
  },
};

describe('Готовность договора к запуску проекта (ADR-27)', () => {
  it('полные данные — проблем нет, начало периода — дата подписания', () => {
    expect(assessLaunchReadiness(ready)).toEqual([]);
    expect(launchStart(ready)).toBe('2026-12-10');
  });
  it('дата начала из договора важнее даты подписания, ручная — важнее обеих', () => {
    const source = {
      ...ready,
      version: { ...ready.version, startsOn: '2027-01-01' },
    };
    expect(launchStart(source)).toBe('2027-01-01');
    expect(launchStart(source, { startsOn: '2027-02-01' })).toBe('2027-02-01');
  });
  it('без даты начала, срока и позиций — каждая проблема отдельно', () => {
    expect(
      assessLaunchReadiness({
        signedOn: null,
        version: {
          startsOn: null,
          endsOn: null,
          periodLength: null,
          periodUnit: null,
          items: [],
        },
      }),
    ).toEqual([
      { code: 'PROJECT_LAUNCH_START_MISSING' },
      { code: 'PROJECT_PERIOD_REQUIRED' },
      { code: 'PROJECT_LAUNCH_SCOPE_EMPTY' },
    ]);
  });
  it('ручная дата окончания снимает проблему срока', () => {
    const source = {
      ...ready,
      version: { ...ready.version, periodLength: null, periodUnit: null },
    };
    expect(assessLaunchReadiness(source)).toEqual([
      { code: 'PROJECT_PERIOD_REQUIRED' },
    ]);
    expect(assessLaunchReadiness(source, { endsOn: '2027-03-01' })).toEqual([]);
  });
  it('объём без единицы работ — проблема с позицией, позиция без объёма допустима', () => {
    expect(
      assessLaunchReadiness({
        ...ready,
        version: {
          ...ready.version,
          items: [
            { id: 'i1', workUnitId: null, volume: '5' },
            { id: 'i2', workUnitId: null, volume: null },
          ],
        },
      }),
    ).toEqual([{ code: 'PROJECT_LAUNCH_UNIT_MISSING', itemId: 'i1' }]);
  });
});
