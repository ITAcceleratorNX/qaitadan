import { DomainError } from '../../../platform/errors/domain-error';
import {
  advanceDeal,
  assertCanLose,
  assertDirection,
  assertOpen,
  assertSalesEditable,
  DEAL_STAGES,
  type DealState,
  returnDeal,
  signDeal,
} from './deal-policy';
const open = (
  stage: DealState['stage'] = 'NEW_LEAD',
  directionId: string | null = 'dir',
): DealState => ({ stage, directionId, status: 'OPEN' });

describe('Правила сделки (§5.4 №3–5, №26)', () => {
  it.each(DEAL_STAGES.slice(0, 7))(
    'разрешает отказ на %s с причиной',
    (stage) => {
      expect(() => {
        assertCanLose(open(stage), 'reason', 'Клиент выбрал другую команду');
      }).not.toThrow();
    },
  );
  it.each(['CONTRACT_APPROVAL', 'CONTRACT_SIGNED'] as const)(
    'запрещает отказ на %s',
    (stage) => {
      expect(() => {
        assertCanLose(open(stage), 'reason', 'comment');
      }).toThrow(new DomainError('DEAL_LOSS_NOT_ALLOWED'));
    },
  );
  it.each([
    ['', 'comment'],
    ['reason', '   '],
  ])('не принимает пустую причину или комментарий', (reason, comment) => {
    expect(() => {
      assertCanLose(open(), reason, comment);
    }).toThrow(new DomainError('DEAL_LOSS_REASON_REQUIRED'));
  });
  it.each(['WON', 'LOST'] as const)(
    'закрытую сделку %s нельзя менять',
    (status) => {
      expect(() => {
        assertOpen({ ...open(), status });
      }).toThrow(new DomainError('DEAL_CLOSED'));
      expect(() => {
        assertSalesEditable({ ...open(), status });
      }).toThrow();
      expect(() => {
        assertCanLose({ ...open(), status }, 'reason', 'comment');
      }).toThrow();
    },
  );
  it('не разрешает продажи править на согласовании', () => {
    expect(() => {
      assertSalesEditable(open('CONTRACT_APPROVAL'));
    }).toThrow(new DomainError('DEAL_STAGE_INVALID'));
    expect(() => {
      assertSalesEditable(open());
    }).not.toThrow();
  });
  it('требует направление начиная с расчёта, но не раньше', () => {
    for (const stage of DEAL_STAGES.slice(0, 3))
      expect(() => {
        assertDirection(open(stage, null));
      }).not.toThrow();
    for (const stage of DEAL_STAGES.slice(3))
      expect(() => {
        assertDirection(open(stage, null));
      }).toThrow(new DomainError('DEAL_DIRECTION_REQUIRED'));
  });
  it('переходит только на следующий этап; не позволяет подписать договор вручную', () => {
    expect(advanceDeal(open(), 'QUALIFICATION', false)).toBe('QUALIFICATION');
    expect(() => advanceDeal(open(), 'FIRST_CALL', false)).toThrow(
      new DomainError('DEAL_STAGE_INVALID'),
    );
    expect(() =>
      advanceDeal(open('CONTRACT_APPROVAL'), 'CONTRACT_SIGNED', true),
    ).toThrow(new DomainError('DEAL_STAGE_INVALID'));
  });
  it('на согласование нужен финальный согласованный расчёт', () => {
    expect(() =>
      advanceDeal(open('FINAL_PROPOSAL'), 'CONTRACT_APPROVAL', false),
    ).toThrow(new DomainError('FINAL_PROPOSAL_REQUIRED'));
    expect(advanceDeal(open('FINAL_PROPOSAL'), 'CONTRACT_APPROVAL', true)).toBe(
      'CONTRACT_APPROVAL',
    );
  });
  it('возврат только с 1.8 на 1.7 с непустой причиной', () => {
    expect(returnDeal(open('CONTRACT_APPROVAL'), 'Доработать КП')).toBe(
      'FINAL_PROPOSAL',
    );
    expect(() => returnDeal(open(), 'Причина')).toThrow();
    expect(() => returnDeal(open('CONTRACT_APPROVAL'), ' ')).toThrow();
  });
});

describe('Подписание договора через фасад продаж', () => {
  it('переводит в 1.9 только открытую сделку с 1.8', () => {
    expect(signDeal(open('CONTRACT_APPROVAL'))).toBe('CONTRACT_SIGNED');
    expect(() => signDeal(open('FINAL_PROPOSAL'))).toThrow();
    expect(() =>
      signDeal({ ...open('CONTRACT_APPROVAL'), status: 'WON' }),
    ).toThrow();
  });
});
