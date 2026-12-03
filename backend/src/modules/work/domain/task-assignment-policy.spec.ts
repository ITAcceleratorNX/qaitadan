import {
  canAssignTask,
  assertTaskAssignment,
  assertTaskExecutor,
  type TaskActor,
} from './task-assignment-policy';
const member = (
  roles: readonly string[],
  projectRoles: readonly string[] = [],
): TaskActor => ({ roles, projectRoles, member: true });
const recipient = (code: string) => ({
  active: true,
  projectMember: true,
  codes: [code],
});
describe('Постановка задач по ТЗ №2 §5', () => {
  it.each(['CEO', 'OPERATIONS_DIRECTOR'])(
    '%s назначает вне проектной команды и по сделке',
    (role) => {
      expect(
        canAssignTask(
          { ...member([role]), member: false },
          { ...recipient('CUSTOM'), projectMember: false },
          false,
        ),
      ).toBe(true);
    },
  );
  it.each(['SMM', 'TARGETOLOGIST', 'VIDEOGRAPHER', 'WEB_DEVELOPER'])(
    'маркетолог назначает %s в своём проекте',
    (code) => {
      expect(
        canAssignTask(member(['OPERATIONS_MARKETER']), recipient(code), true),
      ).toBe(true);
    },
  );
  it.each(['DESIGNER', 'VIDEO_EDITOR'])(
    'маркетолог не назначает %s напрямую',
    (code) => {
      expect(
        canAssignTask(member(['OPERATIONS_MARKETER']), recipient(code), true),
      ).toBe(false);
    },
  );
  it.each(['VIDEOGRAPHER', 'VIDEO_EDITOR', 'DESIGNER'])(
    'SMM назначает %s',
    (code) => {
      expect(
        canAssignTask(member(['PERFORMER'], ['SMM']), recipient(code), true),
      ).toBe(true);
    },
  );
  it.each(['SMM', 'TARGETOLOGIST', 'WEB_DEVELOPER'])(
    'SMM не назначает %s',
    (code) => {
      expect(
        canAssignTask(member(['PERFORMER'], ['SMM']), recipient(code), true),
      ).toBe(false);
    },
  );
  it.each(['DESIGNER', 'VIDEO_EDITOR', 'VIDEOGRAPHER', 'WEB_DEVELOPER'])(
    'таргетолог назначает %s',
    (code) => {
      expect(
        canAssignTask(
          member(['PERFORMER'], ['TARGETOLOGIST']),
          recipient(code),
          true,
        ),
      ).toBe(true);
    },
  );
  it('тимлид может поставить задачу сайтологу своего проекта', () => {
    expect(
      canAssignTask(member(['TEAM_LEAD']), recipient('WEB_DEVELOPER'), true),
    ).toBe(true);
  });
  it('другой участник проекта может поставить задачу видеографу', () => {
    expect(
      canAssignTask(
        member(['PERFORMER'], ['DESIGNER']),
        recipient('VIDEOGRAPHER'),
        true,
      ),
    ).toBe(true);
  });
  it('специализация без назначения SMM в проект не даёт прав SMM', () => {
    expect(
      canAssignTask(
        member(['PERFORMER'], ['DESIGNER']),
        recipient('VIDEO_EDITOR'),
        true,
      ),
    ).toBe(false);
  });
  it.each(['SALES_HEAD', 'FINANCIER'])(
    '%s не ставит задачи по одному факту наличия назначения',
    (role) => {
      expect(
        canAssignTask(member([role]), recipient('VIDEOGRAPHER'), true),
      ).toBe(false);
    },
  );
  it('участие обоих обязательно для неглобального постановщика', () => {
    expect(
      canAssignTask(
        { ...member(['TEAM_LEAD']), member: false },
        recipient('DESIGNER'),
        true,
      ),
    ).toBe(false);
    expect(
      canAssignTask(
        member(['TEAM_LEAD']),
        { ...recipient('DESIGNER'), projectMember: false },
        true,
      ),
    ).toBe(false);
    expect(
      canAssignTask(member(['TEAM_LEAD']), recipient('DESIGNER'), false),
    ).toBe(false);
  });
  it('архив сотрудника запрещает новое назначение даже CEO', () => {
    expect(
      canAssignTask(
        member(['CEO']),
        { ...recipient('SMM'), active: false },
        true,
      ),
    ).toBe(false);
    expect(() => {
      assertTaskAssignment(member(['TEAM_LEAD']), recipient('SMM'), false);
    }).toThrow();
    expect(() => {
      assertTaskAssignment(member(['TEAM_LEAD']), recipient('SMM'), true);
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
