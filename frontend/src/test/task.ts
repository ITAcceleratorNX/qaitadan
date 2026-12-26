import type {
  TaskOptionResponse,
  TaskCardResponse,
  WorkUnitResponse,
} from '../shared/api/schema';

/** Задача по проекту «Тест-Маркета»: монтаж двух роликов. Данные вымышленные. */
export function taskFixture(
  overrides: Partial<TaskCardResponse> = {},
): TaskCardResponse {
  return {
    id: 't-1',
    title: 'Смонтировать 2 ролика',
    description: 'Ролики по сценарию недели',
    type: 'GENERAL',
    status: 'ASSIGNED',
    projectId: 'p-1',
    dealId: null,
    projectPeriodId: 'period-1',
    scopeItemId: 'item-reels',
    assignerUserId: 'u-lead',
    assignerName: 'Тимлид Дана',
    assigneeEmployeeId: 'e-editor',
    assigneeName: 'Монтажёр Ерлан',
    assigneeHasAccount: true,
    assignmentId: 'a-editor',
    plannedVolume: '2',
    workUnitId: 'wu-reel',
    dueAt: '2026-12-20T13:00:00.000Z',
    submittedAt: null,
    acceptedAt: null,
    cancelledAt: null,
    cancelReason: null,
    version: 1,
    createdAt: '2026-12-02T08:00:00.000Z',
    updatedAt: '2026-12-02T08:00:00.000Z',
    context: {
      id: 'p-1',
      type: 'PROJECT',
      title: 'SMM для «Тест-Маркета»',
      linked: true,
    },
    acceptance: null,
    canTakeOver: false,
    ...overrides,
  };
}

/** Монтажёр с позицией «Reels»: план 10, принято 2, в работе 2 — свободно 6. */
export const editorOption: TaskOptionResponse = {
  employeeId: 'e-editor',
  fullName: 'Монтажёр Ерлан',
  allocations: [
    {
      assignmentId: 'a-editor',
      scopeItemId: 'item-reels',
      itemName: 'Reels',
      workUnitId: 'wu-reel',
      allocated: '10',
      accepted: '2',
      reserved: '2',
      available: '6',
    },
  ],
};

export const TASK_ENUMS = {
  payrollReadiness: [
    { code: 'NEEDS_CLARIFICATION', labelRu: 'Требует уточнения' },
  ],
  taskStatus: [
    { code: 'ASSIGNED', labelRu: 'Назначена' },
    { code: 'IN_PROGRESS', labelRu: 'В работе' },
    { code: 'ON_REVIEW', labelRu: 'На проверке' },
    { code: 'REWORK', labelRu: 'На доработке' },
    { code: 'ACCEPTED', labelRu: 'Принята' },
    { code: 'CANCELLED', labelRu: 'Отменена' },
  ],
};

export const REEL_UNIT: WorkUnitResponse = {
  id: 'wu-reel',
  code: 'REEL',
  name: 'ролик',
  isActive: true,
  sortOrder: 1,
  quantityPrecision: 0,
  tracksDuration: true,
  quantityType: 'INTEGER',
};
