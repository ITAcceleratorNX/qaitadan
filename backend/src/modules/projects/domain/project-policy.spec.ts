import { DomainError } from '../../../platform/errors/domain-error';
import {
  assertAssignmentOpen,
  assertAssignmentPeriod,
  assertOpenProject,
  assertPeriodDates,
  assertProjectSource,
  assertProlongation,
  assertStatusChange,
  assertTeamLeadTarget,
  periodDates,
  periodStatus,
  prolongationDate,
} from './project-policy';
describe('Политики проекта и периодов', () => {
  it.each(['LAUNCH', 'ACTIVE', 'ON_HOLD'] as const)(
    '%s допускает работу',
    (s) => {
      expect(() => {
        assertOpenProject(s);
      }).not.toThrow();
    },
  );
  it.each(['COMPLETED', 'TERMINATED'] as const)('%s закрыт', (s) => {
    expect(() => {
      assertOpenProject(s);
    }).toThrow(DomainError);
  });
  it('создаёт проект только из подписанного основного договора выигранной сделки', () => {
    const deal = { status: 'WON', directionId: 'd' };
    const contract = {
      kind: 'CONTRACT',
      status: 'SIGNED',
      currentVersionId: 'v',
    };
    expect(() => {
      assertProjectSource(deal, contract);
    }).not.toThrow();
    for (const row of [
      null,
      { ...contract, kind: 'APPENDIX' },
      { ...contract, status: 'DRAFT' },
      { ...contract, currentVersionId: null },
    ])
      expect(() => {
        assertProjectSource(deal, row);
      }).toThrow(DomainError);
    expect(() => {
      assertProjectSource({ ...deal, status: 'OPEN' }, contract);
    }).toThrow(DomainError);
    expect(() => {
      assertProjectSource({ ...deal, directionId: null }, contract);
    }).toThrow(DomainError);
  });
  it('считает включительные даты по месяцу, дням и фиксированному сроку', () => {
    expect(
      periodDates('2026-12-01', { periodLength: 1, periodUnit: 'MONTH' }),
    ).toEqual({ startsOn: '2026-12-01', endsOn: '2026-12-31' });
    expect(
      periodDates('2026-12-01', { periodLength: 10, periodUnit: 'DAY' }).endsOn,
    ).toBe('2026-12-10');
    expect(
      periodDates('2026-12-01', {
        periodLength: null,
        periodUnit: null,
        endsOn: '2026-12-31',
      }).endsOn,
    ).toBe('2026-12-31');
    expect(
      periodDates('2027-01-01', {
        periodLength: null,
        periodUnit: null,
        startsOn: '2026-12-01',
        endsOn: '2026-12-31',
      }).endsOn,
    ).toBe('2027-01-31');
    expect(() =>
      periodDates('2026-12-01', { periodLength: null, periodUnit: null }),
    ).toThrow(DomainError);
    expect(() => {
      assertPeriodDates({ startsOn: '2026-12-02', endsOn: '2026-12-01' });
    }).toThrow(DomainError);
  });
  it.each([
    ['2026-11-30', 'PLANNED'],
    ['2026-12-01', 'ACTIVE'],
    ['2026-12-31', 'ACTIVE'],
    ['2027-01-01', 'COMPLETED'],
  ])('на %s статус %s', (today, status) => {
    expect(
      periodStatus({ startsOn: '2026-12-01', endsOn: '2026-12-31' }, today),
    ).toBe(status);
  });
  it('закрытые проекты не возобновляются', () => {
    expect(() => {
      assertStatusChange('LAUNCH', 'ACTIVE');
    }).not.toThrow();
    expect(() => {
      assertStatusChange('ON_HOLD', 'COMPLETED');
    }).not.toThrow();
    expect(() => {
      assertStatusChange('COMPLETED', 'ACTIVE');
    }).toThrow(DomainError);
    expect(() => {
      assertStatusChange('ACTIVE', 'LAUNCH');
    }).toThrow(DomainError);
  });
  it('пустой срок допустим для закрытой истории в день создания', () => {
    expect(() => {
      assertAssignmentPeriod('2026-12-01', '2026-12-01');
    }).not.toThrow();
    expect(() => {
      assertAssignmentPeriod('2026-12-01', null);
    }).not.toThrow();
    expect(() => {
      assertAssignmentPeriod('2026-12-01', '2026-11-30');
    }).toThrow(DomainError);
    expect(() => {
      assertAssignmentOpen(null);
    }).not.toThrow();
    expect(() => {
      assertAssignmentOpen('REMOVED');
    }).toThrow(DomainError);
  });
  it('тимлид назначает только своего таргетолога в переданный проект нужного режима', () => {
    expect(() => {
      assertTeamLeadTarget(
        { teamAssignmentMode: 'TEAM_LEADS' },
        new Date(),
        'TARGETOLOGIST',
        true,
      );
    }).not.toThrow();
    expect(() => {
      assertTeamLeadTarget(
        { teamAssignmentMode: 'OPERATIONS_DIRECTOR' },
        new Date(),
        'TARGETOLOGIST',
        true,
      );
    }).toThrow(DomainError);
    expect(() => {
      assertTeamLeadTarget(
        { teamAssignmentMode: 'TEAM_LEADS' },
        null,
        'TARGETOLOGIST',
        true,
      );
    }).toThrow(DomainError);
    expect(() => {
      assertTeamLeadTarget(
        { teamAssignmentMode: 'TEAM_LEADS' },
        new Date(),
        'SMM',
        true,
      );
    }).toThrow(DomainError);
    expect(() => {
      assertTeamLeadTarget(
        { teamAssignmentMode: 'TEAM_LEADS' },
        new Date(),
        'TARGETOLOGIST',
        false,
      );
    }).toThrow(DomainError);
  });
  it('непродление требует причины', () => {
    expect(() => {
      assertProlongation('EXTENDED');
    }).not.toThrow();
    expect(() => {
      assertProlongation('NOT_EXTENDED', 'reason');
    }).not.toThrow();
    expect(() => {
      assertProlongation('NOT_EXTENDED');
    }).toThrow(DomainError);
  });
  it('границы календаря отклоняются понятной ошибкой', () => {
    expect(prolongationDate('2026-12-31', 5)).toBe('2026-12-26');
    expect(() => prolongationDate('0100-01-01', 5)).toThrow(DomainError);
    expect(() => prolongationDate('2026-12-31', 2000000000)).toThrow(
      DomainError,
    );
    expect(() => {
      assertPeriodDates({ startsOn: 'invalid', endsOn: '2026-12-31' });
    }).toThrow(DomainError);
    expect(() => {
      assertPeriodDates({ startsOn: '2026-12-01', endsOn: 'invalid' });
    }).toThrow(DomainError);
  });
});
