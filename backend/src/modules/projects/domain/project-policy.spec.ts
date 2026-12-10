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
  automaticStatus,
  type LifecycleFacts,
  periodDates,
  periodStatus,
  prolongationDate,
} from './project-policy';
describe('Политики проекта и периодов', () => {
  it.each(['TEAM_FORMING', 'PREPARATION', 'ACTIVE', 'ON_HOLD'] as const)(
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
  describe('жизненный цикл (ADR-27)', () => {
    const ready: LifecycleFacts = {
      requiresStrategySession: false,
      hasResponsible: true,
      teamConfirmed: true,
      strategySessionHeld: false,
    };
    const qaitadan = { ...ready, requiresStrategySession: true };
    const code = (
      from: Parameters<typeof assertStatusChange>[0],
      to: Parameters<typeof assertStatusChange>[1],
      facts: LifecycleFacts,
    ) => {
      try {
        assertStatusChange(from, to, facts);
        return null;
      } catch (error) {
        return error instanceof DomainError ? error.code : 'OTHER';
      }
    };
    it('закрытые проекты не возобновляются', () => {
      expect(code('ON_HOLD', 'COMPLETED', ready)).toBe(null);
      expect(code('COMPLETED', 'ACTIVE', ready)).toBe('PROJECT_STATUS_INVALID');
      expect(code('ACTIVE', 'TEAM_FORMING', ready)).toBe(
        'PROJECT_STATUS_INVALID',
      );
    });
    it('без стратсессии работа начинается после ответственного и утверждённого состава', () => {
      expect(code('TEAM_FORMING', 'ACTIVE', ready)).toBe(null);
      expect(
        code('TEAM_FORMING', 'ACTIVE', {
          ...ready,
          hasResponsible: false,
        }),
      ).toBe('PROJECT_RESPONSIBLE_REQUIRED');
      expect(
        code('TEAM_FORMING', 'ACTIVE', {
          ...ready,
          teamConfirmed: false,
        }),
      ).toBe('PROJECT_TEAM_NOT_CONFIRMED');
      expect(code('TEAM_FORMING', 'PREPARATION', ready)).toBe(
        'PROJECT_STATUS_INVALID',
      );
    });
    it('со стратсессией работа начинается только после её проведения', () => {
      expect(code('TEAM_FORMING', 'ACTIVE', qaitadan)).toBe(
        'PROJECT_STRATEGY_SESSION_REQUIRED',
      );
      expect(code('TEAM_FORMING', 'PREPARATION', qaitadan)).toBe(null);
      expect(code('PREPARATION', 'ACTIVE', qaitadan)).toBe(
        'PROJECT_STRATEGY_SESSION_REQUIRED',
      );
      expect(
        code('PREPARATION', 'ACTIVE', {
          ...qaitadan,
          strategySessionHeld: true,
        }),
      ).toBe(null);
      expect(code('ON_HOLD', 'ACTIVE', qaitadan)).toBe(
        'PROJECT_STRATEGY_SESSION_REQUIRED',
      );
    });
    it('в подготовку переходит сам, когда выполнено последнее условие', () => {
      expect(automaticStatus('TEAM_FORMING', qaitadan)).toBe('PREPARATION');
      expect(automaticStatus('TEAM_FORMING', ready)).toBeNull();
      expect(
        automaticStatus('TEAM_FORMING', { ...qaitadan, teamConfirmed: false }),
      ).toBeNull();
      expect(automaticStatus('ON_HOLD', qaitadan)).toBeNull();
    });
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
