import {
  assertWorkBinding,
  assertTaskTransition,
  assertTaskDeletable,
  assertTaskOpen,
  assertTaskReason,
  assertTaskVolume,
  acceptedVolume,
  assertTaskKind,
} from './task-policy';
describe('Жизненный цикл и объём задачи', () => {
  it('разрешает XOR и только цепочку позиции через период проекта', () => {
    expect(() => {
      assertWorkBinding({
        projectId: 'p',
        projectPeriodId: 'period',
        scopeItemId: 'item',
      });
    }).not.toThrow();
    expect(() => {
      assertWorkBinding({ dealId: 'd' });
    }).not.toThrow();
    for (const fields of [
      {},
      { projectId: 'p', dealId: 'd' },
      { projectId: 'p', scopeItemId: 'item' },
      { dealId: 'd', projectPeriodId: 'period' },
    ])
      expect(() => {
        assertWorkBinding(fields);
      }).toThrow();
  });
  it('ведёт через работу, проверку, доработку и повторную сдачу к приёмке', () => {
    for (const [from, to] of [
      ['ASSIGNED', 'IN_PROGRESS'],
      ['IN_PROGRESS', 'ON_REVIEW'],
      ['ON_REVIEW', 'REWORK'],
      ['REWORK', 'ON_REVIEW'],
      ['ON_REVIEW', 'ACCEPTED'],
    ] as const)
      expect(() => {
        assertTaskTransition(from, to);
      }).not.toThrow();
  });
  it('принятие с места, самоприёмка статуса, отмена неначатой и продолжение завершённой запрещены', () => {
    for (const [from, to] of [
      ['ASSIGNED', 'ACCEPTED'],
      ['ASSIGNED', 'CANCELLED'],
      ['ACCEPTED', 'REWORK'],
      ['CANCELLED', 'ASSIGNED'],
      ['ON_REVIEW', 'ON_REVIEW'],
    ] as const)
      expect(() => {
        assertTaskTransition(from, to);
      }).toThrow();
  });
  it.each(['IN_PROGRESS', 'ON_REVIEW', 'REWORK'] as const)(
    'отменяет %s с причиной, но не удаляет',
    (status) => {
      expect(() => {
        assertTaskTransition(status, 'CANCELLED');
      }).not.toThrow();
      expect(() => {
        assertTaskDeletable(status);
      }).toThrow();
    },
  );
  it('удаление доступно только до начала, закрытая работа не возобновляется', () => {
    expect(() => {
      assertTaskDeletable('ASSIGNED');
    }).not.toThrow();
    expect(() => {
      assertTaskOpen('IN_PROGRESS');
    }).not.toThrow();
    expect(() => {
      assertTaskOpen('ACCEPTED');
    }).toThrow();
    expect(() => {
      assertTaskOpen('CANCELLED');
    }).toThrow();
    expect(() => {
      assertTaskReason('  ');
    }).toThrow();
    expect(() => {
      assertTaskReason(null);
    }).toThrow();
    expect(() => {
      assertTaskReason('Переделать монтаж');
    }).not.toThrow();
  });
  it('метрический факт задаётся явно, может превысить план и сохраняет дробные единицы', () => {
    expect(acceptedVolume('unit', '12.125')).toBe('12.125');
    expect(() => acceptedVolume('unit')).toThrow();
    expect(() => acceptedVolume('unit', '0')).toThrow();
    expect(() => {
      assertTaskVolume('0', 'unit');
    }).toThrow();
    expect(() => {
      assertTaskVolume('1', null);
    }).toThrow();
    expect(() => {
      assertTaskVolume(null, null);
    }).not.toThrow();
    expect(() => {
      assertTaskVolume('1.005', 'unit');
    }).not.toThrow();
  });
  it('неметрическая задача тоже имеет приёмку, но не создаёт фиктивных единиц', () => {
    expect(acceptedVolume(null)).toBe('0');
    expect(acceptedVolume(null, '0.000')).toBe('0');
    expect(() => acceptedVolume(null, '1')).toThrow();
  });
  it('тип задачи согласован с источником и настройкой направления', () => {
    const deal = { projectId: null, requiresStrategySession: false };
    const project = { projectId: 'p', requiresStrategySession: true };
    expect(() => {
      assertTaskKind(undefined, deal);
    }).not.toThrow();
    expect(() => {
      assertTaskKind('GENERAL', deal);
    }).not.toThrow();
    expect(() => {
      assertTaskKind('PROLONGATION_REPORT', deal);
    }).toThrow();
    expect(() => {
      assertTaskKind('PROLONGATION_CALL', project);
    }).toThrow();
    expect(() => {
      assertTaskKind('PROLONGATION_REPORT', project, 'period');
    }).not.toThrow();
    expect(() => {
      assertTaskKind('STRATEGY_SESSION', project);
    }).not.toThrow();
    expect(() => {
      assertTaskKind('STRATEGY_SESSION', {
        ...project,
        requiresStrategySession: false,
      });
    }).toThrow();
  });
});
