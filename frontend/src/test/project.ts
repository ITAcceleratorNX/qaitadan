import type { ProjectResponse } from '../shared/api/schema';

/** Полная карточка проекта Qaitadan в статусе «Формирование команды». */
export function projectFixture(
  overrides: Partial<ProjectResponse> = {},
): ProjectResponse {
  return {
    id: 'p-1',
    name: 'SMM для «Тест-Маркета»',
    client: { id: 'c-1', name: 'Тест-Маркет' },
    directionId: 'd-1',
    status: 'TEAM_FORMING',
    startDate: '2026-12-01',
    endDate: '2027-02-28',
    version: 3,
    latestPeriod: null,
    dealId: 'deal-1',
    contractId: 'contract-1',
    description: null,
    code: null,
    responsibleUserId: 'u-marketer',
    responsibleName: 'Маркетолог Алия',
    complexityLevelId: null,
    complexity: {
      levelId: null,
      name: null,
      comment: null,
      assessedAt: null,
      assessedById: null,
    },
    rules: {
      requiresStrategySession: true,
      teamAssignmentMode: 'OPERATIONS_DIRECTOR',
    },
    team: { count: 0, members: [] },
    teamConfirmedAt: null,
    strategySession: {
      status: 'REQUIRED',
      ownerUserId: 'u-marketer',
      eventId: null,
      heldAt: null,
      heldById: null,
    },
    handedOverAt: null,
    launchedAt: '2026-12-01T09:00:00Z',
    closedAt: null,
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-01T09:00:00Z',
    ...overrides,
  };
}
