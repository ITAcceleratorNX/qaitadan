import {
  canAssignTask,
  assertTaskAssignment,
  assertTaskExecutor,
  type TaskActor,
  type TaskReach,
} from './task-assignment-policy';
const actor = ({
  global = false,
  inProject = true,
  reach = [],
  projectRoles = [],
  member = true,
}: {
  global?: boolean;
  inProject?: boolean;
  reach?: readonly TaskReach[];
  projectRoles?: readonly string[];
  member?: boolean;
} = {}): TaskActor => ({
  global,
  inProject,
  reach: new Set(reach),
  projectRoles,
  member,
});
/** Права ролей по умолчанию (role-grants.ts): так тест читается как ТЗ. */
const CEO = actor({ global: true });
const TEAM_LEAD = actor({ reach: ['MEMBERS'] });
const MARKETER = actor({ reach: ['MARKETING'] });
const performer = (projectRole: string) =>
  actor({ reach: ['BY_PROJECT_ROLE'], projectRoles: [projectRole] });
const recipient = (code: string) => ({
  active: true,
  projectMember: true,
  codes: [code],
});
describe('Постановка задач по ТЗ №2 §5', () => {
  it('право ставить задачи везде действует вне проектной команды и по сделке', () => {
    expect(
      canAssignTask(
        { ...CEO, member: false },
        { ...recipient('CUSTOM'), projectMember: false },
        false,
      ),
    ).toBe(true);
  });
  it.each(['SMM', 'TARGETOLOGIST', 'VIDEOGRAPHER', 'WEB_DEVELOPER'])(
    'маркетолог назначает %s в своём проекте',
    (code) => {
      expect(canAssignTask(MARKETER, recipient(code), true)).toBe(true);
    },
  );
  it.each(['DESIGNER', 'VIDEO_EDITOR'])(
    'маркетолог не назначает %s напрямую',
    (code) => {
      expect(canAssignTask(MARKETER, recipient(code), true)).toBe(false);
    },
  );
  it('право маркетолога не включает правила SMM: роль в проекте его не расширяет', () => {
    expect(
      canAssignTask(
        { ...MARKETER, projectRoles: ['SMM'] },
        recipient('DESIGNER'),
        true,
      ),
    ).toBe(false);
  });
  it.each(['VIDEOGRAPHER', 'VIDEO_EDITOR', 'DESIGNER'])(
    'SMM назначает %s',
    (code) => {
      expect(canAssignTask(performer('SMM'), recipient(code), true)).toBe(true);
    },
  );
  it.each(['SMM', 'TARGETOLOGIST', 'WEB_DEVELOPER'])(
    'SMM не назначает %s',
    (code) => {
      expect(canAssignTask(performer('SMM'), recipient(code), true)).toBe(
        false,
      );
    },
  );
  it.each(['DESIGNER', 'VIDEO_EDITOR', 'VIDEOGRAPHER', 'WEB_DEVELOPER'])(
    'таргетолог назначает %s',
    (code) => {
      expect(
        canAssignTask(performer('TARGETOLOGIST'), recipient(code), true),
      ).toBe(true);
    },
  );
  it('тимлид может поставить задачу сайтологу своего проекта', () => {
    expect(canAssignTask(TEAM_LEAD, recipient('WEB_DEVELOPER'), true)).toBe(
      true,
    );
  });
  it('другой участник проекта может поставить задачу видеографу', () => {
    expect(
      canAssignTask(performer('DESIGNER'), recipient('VIDEOGRAPHER'), true),
    ).toBe(true);
  });
  it('специализация без назначения SMM в проект не даёт прав SMM', () => {
    expect(
      canAssignTask(performer('DESIGNER'), recipient('VIDEO_EDITOR'), true),
    ).toBe(false);
  });
  it('без права ставить задачи в проекте назначение в него ничего не даёт', () => {
    expect(
      canAssignTask(
        actor({ inProject: false, reach: ['MEMBERS'] }),
        recipient('VIDEOGRAPHER'),
        true,
      ),
    ).toBe(false);
  });
  it('участие обоих обязательно для неглобального постановщика', () => {
    expect(
      canAssignTask(
        { ...TEAM_LEAD, member: false },
        recipient('DESIGNER'),
        true,
      ),
    ).toBe(false);
    expect(
      canAssignTask(
        TEAM_LEAD,
        { ...recipient('DESIGNER'), projectMember: false },
        true,
      ),
    ).toBe(false);
    expect(canAssignTask(TEAM_LEAD, recipient('DESIGNER'), false)).toBe(false);
  });
  it('архив сотрудника запрещает новое назначение даже при праве ставить везде', () => {
    expect(
      canAssignTask(CEO, { ...recipient('SMM'), active: false }, true),
    ).toBe(false);
    expect(() => {
      assertTaskAssignment(TEAM_LEAD, recipient('SMM'), false);
    }).toThrow();
    expect(() => {
      assertTaskAssignment(TEAM_LEAD, recipient('SMM'), true);
    }).not.toThrow();
  });
  it('после снятия задача остаётся только для чтения', () => {
    expect(() => {
      assertTaskExecutor(true, true, false, true);
    }).toThrow();
    expect(() => {
      assertTaskExecutor(true, true, true, true);
    }).not.toThrow();
    expect(() => {
      assertTaskExecutor(false, true, true, true);
    }).toThrow();
    expect(() => {
      assertTaskExecutor(true, false, true, true);
    }).toThrow();
    expect(() => {
      assertTaskExecutor(true, true, false, false);
    }).not.toThrow();
  });
});
