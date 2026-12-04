import { assignmentOf } from '../../../../test/support/access';
import { AccessContext, type RoleAssignment } from '../../../access/policy';
import type { Role } from '../../../../test/support/roles';
import { taskActor } from './work-actors';
import type { WorkParent } from './work-parent';

/** Роли по умолчанию: их права — эталон test/support/default-role-grants.ts. */
type Code = Role;

const QAITADAN = 'direction-qaitadan';
const ADWAVE = 'direction-adwave';

const project = (
  directionId: string | null,
  actorMember = true,
): WorkParent => ({
  id: 'project-1',
  projectId: 'project-1',
  dealId: 'deal-1',
  clientId: 'client-1',
  directionId,
  name: 'Проект',
  status: 'ACTIVE',
  actorMember,
  actorProjectRoles: ['SMM'],
  requiresStrategySession: false,
});

const actorOf = (parent: WorkParent, ...assignments: RoleAssignment[]) => {
  const { global, inProject, reach } = taskActor(
    new AccessContext('user-1', assignments, 'employee-1'),
    parent,
  );
  return { global, inProject, reach: [...reach] };
};

/** Права ролей по умолчанию дают те же возможности, что раньше давали их коды. */
describe('taskActor: права постановщика в направлении записи', () => {
  it.each<Code>(['CEO', 'OPERATIONS_DIRECTOR'])(
    '%s ставит задачи везде, в том числе по сделке без направления',
    (role) => {
      expect(actorOf(project(null), assignmentOf(role, null))).toEqual({
        global: true,
        inProject: true,
        reach: [],
      });
    },
  );

  it.each<[Code, string]>([
    ['TEAM_LEAD', 'MEMBERS'],
    ['OPERATIONS_MARKETER', 'MARKETING'],
    ['PERFORMER', 'BY_PROJECT_ROLE'],
  ])('%s ставит задачи в своём проекте: %s', (role, reach) => {
    expect(actorOf(project(QAITADAN), assignmentOf(role, [QAITADAN]))).toEqual({
      global: false,
      inProject: true,
      reach: [reach],
    });
  });

  it('право тимлида в Adwave не действует в проекте Qaitadan, где он исполнитель', () => {
    expect(
      actorOf(
        project(QAITADAN),
        assignmentOf('TEAM_LEAD', [ADWAVE]),
        assignmentOf('PERFORMER', [QAITADAN]),
      ),
    ).toEqual({ global: false, inProject: true, reach: ['BY_PROJECT_ROLE'] });
  });

  it('вне команды проекта права ASSIGNED не действуют', () => {
    expect(
      actorOf(project(QAITADAN, false), assignmentOf('TEAM_LEAD', [QAITADAN])),
    ).toEqual({ global: false, inProject: false, reach: [] });
  });

  it.each<Code>(['SALES_HEAD', 'FINANCIER', 'ADMIN'])(
    '%s задачи не ставит',
    (role) => {
      expect(
        actorOf(project(QAITADAN), assignmentOf(role, [QAITADAN])),
      ).toEqual({ global: false, inProject: false, reach: [] });
    },
  );
});
