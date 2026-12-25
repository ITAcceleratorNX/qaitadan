import type {
  ProjectResponse,
  TeamAssignmentResponse,
} from '../shared/api/schema';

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
      adwavePay: false,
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

/** Действующий участник проекта projectFixture(): сайтолог без ставки. */
export function teamMemberFixture(
  overrides: Partial<TeamAssignmentResponse> = {},
): TeamAssignmentResponse {
  return {
    id: 'a-1',
    projectId: 'p-1',
    dealId: null,
    employeeId: 'e-1',
    employeeName: 'Сайтолог Дана',
    projectRoleId: 'r-site',
    roleCode: 'SITE',
    roleName: 'Сайтолог',
    stage: 'CONFIRMED',
    validFrom: '2026-12-01',
    validTo: null,
    endReason: null,
    endComment: null,
    replacedByAssignmentId: null,
    sourceAssignmentId: null,
    transferSourceId: null,
    sharePercent: '100.0000',
    assignedById: 'u-ops',
    version: 2,
    payroll: null,
    ...overrides,
  };
}
