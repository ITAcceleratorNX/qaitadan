import { Role } from '@prisma/client';
import { AccessContext } from './access-context';
import { P } from './permissions';
import { scopeWhere } from './scope-where';

const contextFor = (roles: Role[], employeeId: string | null = 'employee-1') =>
  new AccessContext('user-1', roles, employeeId);

describe('AccessContext', () => {
  it('без ролей нет никаких прав', () => {
    const access = contextFor([]);

    expect(access.permissions).toEqual([]);
    expect(access.can(P.CATALOG_READ)).toBe(false);
    expect(access.canForEmployee(P.COMPENSATION_READ, 'employee-1')).toBe(
      false,
    );
  });

  it('МОП + исполнитель: свои сделки и назначенные проекты, но не маржа проектов (ТЗ §8)', () => {
    const access = contextFor([Role.SALES, Role.PERFORMER]);

    expect([...access.scopesFor(P.DEAL_FINANCE_READ)]).toEqual(['RESPONSIBLE']);
    expect([...access.scopesFor(P.PROJECT_READ)]).toEqual(['ASSIGNED']);
    expect(access.can(P.PROJECT_FINANCE_READ)).toBe(false);
  });

  it('области одного разрешения из разных ролей объединяются', () => {
    const access = contextFor([Role.TEAM_LEAD, Role.PERFORMER]);

    expect([...access.scopesFor(P.PROJECT_READ)].sort()).toEqual([
      'ASSIGNED',
      'TEAM',
    ]);
  });

  it('разрешения для фронтенда отсортированы и без повторов', () => {
    const { permissions } = contextFor([Role.CEO, Role.OPERATIONS_DIRECTOR]);

    expect(permissions).toEqual([...new Set(permissions)].sort());
  });

  it.each([
    ['ALL — любой сотрудник', [Role.CEO], null, 'employee-2', true],
    ['SELF — свой', [Role.PERFORMER], 'employee-1', 'employee-1', true],
    ['SELF — чужой', [Role.PERFORMER], 'employee-1', 'employee-2', false],
    ['SELF без сотрудника', [Role.PERFORMER], null, 'employee-1', false],
    ['нет права', [Role.ADMIN], 'employee-1', 'employee-1', false],
  ])('canForEmployee: %s', (_name, roles, own, target, expected) => {
    expect(
      contextFor(roles, own).canForEmployee(P.COMPENSATION_READ, target),
    ).toBe(expected);
  });
});

describe('scopeWhere', () => {
  interface Where {
    owner?: string;
    member?: string | null;
  }
  const filters = {
    RESPONSIBLE: ({ userId }: AccessContext): Where => ({ owner: userId }),
    ASSIGNED: ({ employeeId }: AccessContext): Where | null =>
      employeeId ? { member: employeeId } : null,
  };
  const where = (
    access: AccessContext,
    permission: 'deal.read' | 'project.read',
  ) => scopeWhere<Where>(access, permission, filters);

  it('ALL не ограничивает выборку, даже если есть и узкая область', () => {
    expect(where(contextFor([Role.SALES, Role.CEO]), P.DEAL_READ)).toEqual({});
  });

  it('подставляет пользователя или сотрудника из контекста', () => {
    const access = contextFor([Role.SALES, Role.PERFORMER]);

    expect(where(access, P.DEAL_READ)).toEqual({
      AND: [{ OR: [{ owner: 'user-1' }] }],
    });
    expect(where(access, P.PROJECT_READ)).toEqual({
      AND: [{ OR: [{ member: 'employee-1' }] }],
    });
  });

  it.each([
    ['нет права', contextFor([Role.LAWYER])],
    ['нет сотрудника', contextFor([Role.PERFORMER], null)],
    ['модуль не описал область (TEAM)', contextFor([Role.TEAM_LEAD])],
  ])('закрывает всё, если %s', (_name, access) => {
    // Пустой OR Prisma может отбросить, поэтому условие всегда ложно само по себе
    expect(where(access, P.PROJECT_READ)).toEqual({
      AND: [{ id: { in: [] } }],
    });
  });
});
