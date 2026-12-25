import type { DomainError } from '../../../platform/errors/domain-error';
import {
  assertAllocationCovers,
  assertReservable,
  planAfterHandover,
  transferableVolume,
  volumeBalance,
  type VolumeFigures,
} from './volume-balance';

const figures = {
  contractPlan: '10',
  allocated: '10',
  accepted: '0',
  reserved: '0',
  acceptedAll: '0',
  reservedAll: '0',
};

describe('volumeBalance (ADR-28 D2)', () => {
  it('сквозной пример ТЗ §11: план 10, принято 2 — остаток 8, исполнение 20%', () => {
    expect(
      volumeBalance({ ...figures, accepted: '2', acceptedAll: '2' }),
    ).toEqual({
      contractPlan: '10',
      allocated: '10',
      accepted: '2',
      reserved: '0',
      executionRemainder: '8',
      available: '8',
      completionPercent: '20',
    });
  });

  it('резерв незакрытых задач уменьшает доступное, но не остаток исполнения', () => {
    const balance = volumeBalance({
      ...figures,
      accepted: '2',
      reserved: '3',
      acceptedAll: '2',
      reservedAll: '3',
    });
    expect(balance.executionRemainder).toBe('8');
    expect(balance.available).toBe('5');
  });

  it('доступное ограничено договорным остатком позиции после замены', () => {
    // Прежний сотрудник принял 4 из 10, новому распределено 10
    const balance = volumeBalance({ ...figures, acceptedAll: '4' });
    expect(balance.available).toBe('6');
  });

  it('без персонального плана процента и остатка нет, доступно 0', () => {
    const balance = volumeBalance({ ...figures, allocated: null });
    expect(balance.completionPercent).toBeNull();
    expect(balance.executionRemainder).toBeNull();
    expect(balance.available).toBe('0');
  });

  it('нулевой план — процент «не применимо»', () => {
    expect(
      volumeBalance({ ...figures, allocated: '0' }).completionPercent,
    ).toBeNull();
  });

  it('дробные единицы считаются без потери точности', () => {
    expect(
      volumeBalance({
        ...figures,
        allocated: '0.3',
        accepted: '0.1',
        acceptedAll: '0.1',
        contractPlan: '0.3',
      }).available,
    ).toBe('0.2');
  });
});

function reserveError(f: VolumeFigures, extra: string) {
  try {
    assertReservable(f, extra);
  } catch (e) {
    return e as DomainError;
  }
  return null;
}

describe('assertReservable', () => {
  it('разрешает резерв ровно до остатка', () => {
    expect(
      reserveError({ ...figures, accepted: '2', acceptedAll: '2' }, '8'),
    ).toBeNull();
  });

  it('сверх персонального плана — TASK_VOLUME_OVER_ALLOCATION с доступным', () => {
    const error = reserveError(
      { ...figures, reserved: '9', reservedAll: '9' },
      '2',
    );
    expect(error?.code).toBe('TASK_VOLUME_OVER_ALLOCATION');
    expect(error?.details).toEqual({ available: '1' });
  });

  it('сверх договорного плана — TASK_VOLUME_OVER_CONTRACT', () => {
    expect(reserveError({ ...figures, acceptedAll: '4' }, '7')?.code).toBe(
      'TASK_VOLUME_OVER_CONTRACT',
    );
  });

  it.each([null, '0'])(
    'без распределения (%s) — TASK_ALLOCATION_REQUIRED',
    (allocated) => {
      expect(reserveError({ ...figures, allocated }, '1')?.code).toBe(
        'TASK_ALLOCATION_REQUIRED',
      );
    },
  );
});

describe('assertAllocationCovers', () => {
  const check = (planned: string | null) => {
    try {
      assertAllocationCovers({ accepted: '2', reserved: '3' }, planned);
    } catch (e) {
      return e as DomainError;
    }
    return null;
  };
  it('разрешает план не меньше принятого и резерва', () => {
    expect(check('5')).toBeNull();
    expect(check('7')).toBeNull();
  });
  it.each(['4.999', null])('запрещает сократить до %s', (planned) => {
    const error = check(planned);
    expect(error?.code).toBe('PROJECT_SCOPE_BELOW_COMMITTED');
    expect(error?.details).toEqual({ committed: '5' });
  });
  it('без задач план можно снять', () => {
    expect(() => {
      assertAllocationCovers({ accepted: '0', reserved: '0' }, null);
    }).not.toThrow();
  });
});

describe('передача остатка плана при замене', () => {
  const editor = { allocated: '12', accepted: '8', reserved: '1' };

  it('передать можно план без принятого и без незакрытых задач', () => {
    expect(transferableVolume(editor)).toBe('3');
    expect(transferableVolume({ ...editor, allocated: null })).toBe('0');
    expect(planAfterHandover(editor, '3')).toBe('9');
    expect(planAfterHandover(editor, '1')).toBe('11');
  });

  it('весь план передан — у прежнего исполнителя плана нет, а не ноль', () => {
    expect(
      planAfterHandover(
        { allocated: '12', accepted: '0', reserved: '0' },
        '12',
      ),
    ).toBeNull();
  });

  it('больше остатка — отказ с доступным объёмом', () => {
    let error: DomainError | undefined;
    try {
      planAfterHandover(editor, '4');
    } catch (caught) {
      error = caught as DomainError;
    }
    expect(error?.code).toBe('ASSIGNMENT_HANDOVER_OVER_REMAINDER');
    expect(error?.details).toEqual({ available: '3' });
  });
});
