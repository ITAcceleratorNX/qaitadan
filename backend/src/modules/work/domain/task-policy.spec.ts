import {
  assertWorkBinding,
  assertTaskTransition,
  assertTaskDeletable,
  assertTaskOpen,
  assertTaskReason,
  assertTaskVolume,
  submittedQuantity,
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
      ['REWORK', 'IN_PROGRESS'],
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
  it('план задачи — положительный объём только с единицей', () => {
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
  describe('версия результата (ADR-28 D3)', () => {
    const counted = {
      workUnitId: 'unit',
      tracksDuration: false,
      plannedVolume: '2',
      counted: true,
    };
    const reels = { ...counted, tracksDuration: true };
    it('требует описание, ссылку или файл', () => {
      expect(() => submittedQuantity(counted, { quantity: '1' })).toThrow(
        'TASK_RESULT_REQUIRED',
      );
      expect(
        submittedQuantity(counted, { quantity: '1', links: ['https://x.kz'] }),
      ).toBe('1');
      expect(
        submittedQuantity(counted, { quantity: '1', fileIds: ['f'] }),
      ).toBe('1');
    });
    it('организационная задача сдаётся без единиц', () => {
      const general = { ...counted, workUnitId: null, counted: false };
      expect(submittedQuantity(general, { result: 'Готово' })).toBe('0');
      expect(
        submittedQuantity(general, { result: 'Готово', quantity: '0' }),
      ).toBe('0');
      expect(() =>
        submittedQuantity(general, { result: 'Готово', quantity: '1' }),
      ).toThrow('TASK_VOLUME_INVALID');
    });
    it('учитываемая задача — положительное количество не больше плана (В1)', () => {
      expect(() => submittedQuantity(counted, { result: 'r' })).toThrow(
        'TASK_VOLUME_INVALID',
      );
      expect(submittedQuantity(counted, { result: 'r', quantity: '1.5' })).toBe(
        '1.5',
      );
      try {
        submittedQuantity(counted, { result: 'r', quantity: '3' });
        throw new Error('expected TASK_VOLUME_OVER_PLAN');
      } catch (e) {
        expect(e).toMatchObject({
          code: 'TASK_VOLUME_OVER_PLAN',
          details: { submitted: '3', planned: '2' },
        });
      }
    });
    it('задача с единицей вне договора не ограничена планом', () => {
      expect(
        submittedQuantity(
          { ...counted, counted: false, plannedVolume: null },
          { result: 'r', quantity: '5' },
        ),
      ).toBe('5');
    });
    it('ролики: целое количество и длительность каждого', () => {
      const first = { durationSeconds: 30 };
      const items = [first, { durationSeconds: 45 }];
      expect(
        submittedQuantity(reels, { result: 'r', quantity: '2', items }),
      ).toBe('2');
      for (const input of [
        { quantity: '2', items: [first] },
        { quantity: '1.5', items },
        { quantity: '2', items: [first, { durationSeconds: 0 }] },
        { quantity: '2', items: [first, {}] },
      ])
        expect(() =>
          submittedQuantity(reels, { result: 'r', ...input }),
        ).toThrow('TASK_DURATIONS_REQUIRED');
    });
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
    // Автозадачу пролонгации ставит период (§4.1), руками — нельзя
    expect(() => {
      assertTaskKind('PROLONGATION_REPORT', project, 'period');
    }).toThrow('TASK_SYSTEM_MANAGED');
    expect(() => {
      assertTaskKind('PROLONGATION_CALL', project, 'period');
    }).not.toThrow();
    expect(() => {
      assertTaskKind('STRATEGY_SESSION', project);
    }).toThrow('TASK_SYSTEM_MANAGED');
    expect(() => {
      assertTaskKind('STRATEGY_SESSION', {
        ...project,
        requiresStrategySession: false,
      });
    }).toThrow();
  });
});
