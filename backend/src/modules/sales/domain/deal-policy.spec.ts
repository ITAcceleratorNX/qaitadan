import { DomainError } from '../../../platform/errors/domain-error';
import {
  advanceDeal,
  assertCalculable,
  assertCanLose,
  assertDirection,
  assertNoteAllowed,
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
const checks = (hasFinalProposal: boolean, hasFixedCalculation = true) => ({
  hasFinalProposal,
  hasFixedCalculation,
  hasSentProposal: true,
});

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
    expect(advanceDeal(open(), 'QUALIFICATION', checks(false))).toBe(
      'QUALIFICATION',
    );
    expect(() => advanceDeal(open(), 'FIRST_CALL', checks(false))).toThrow(
      new DomainError('DEAL_STAGE_INVALID'),
    );
    expect(() =>
      advanceDeal(open('CONTRACT_APPROVAL'), 'CONTRACT_SIGNED', checks(true)),
    ).toThrow(new DomainError('DEAL_STAGE_INVALID'));
  });
  it('на согласование нужен финальный согласованный расчёт', () => {
    expect(() =>
      advanceDeal(open('FINAL_PROPOSAL'), 'CONTRACT_APPROVAL', checks(false)),
    ).toThrow(new DomainError('FINAL_PROPOSAL_REQUIRED'));
    expect(
      advanceDeal(open('FINAL_PROPOSAL'), 'CONTRACT_APPROVAL', checks(true)),
    ).toBe('CONTRACT_APPROVAL');
  });
  it('на 1.5 и 1.7 нужна зафиксированная версия расчёта (ТЗ калькулятора, §6)', () => {
    for (const [from, to] of [
      ['PROJECT_CALCULATION', 'INDIVIDUAL_PROPOSAL'],
      ['SECOND_CALL', 'FINAL_PROPOSAL'],
    ] as const) {
      expect(() => advanceDeal(open(from), to, checks(false, false))).toThrow(
        new DomainError('CALCULATION_REQUIRED'),
      );
      expect(advanceDeal(open(from), to, checks(false))).toBe(to);
    }
  });
  it('на 1.6 нужно отправленное индивидуальное КП или отметка «вне CRM»', () => {
    const move = (hasSentProposal: boolean) =>
      advanceDeal(open('INDIVIDUAL_PROPOSAL'), 'SECOND_CALL', {
        ...checks(false),
        hasSentProposal,
      });
    expect(() => move(false)).toThrow(
      new DomainError('SENT_PROPOSAL_REQUIRED'),
    );
    expect(move(true)).toBe('SECOND_CALL');
  });
  it('расчёт меняют только на 1.4–1.6 открытой сделки', () => {
    DEAL_STAGES.forEach((stage, at) => {
      const call = () => {
        assertCalculable(open(stage));
      };
      if (at >= 3 && at <= 5) expect(call).not.toThrow();
      else expect(call).toThrow(new DomainError('CALCULATION_STAGE_INVALID'));
    });
    expect(() => {
      assertCalculable({ ...open('SECOND_CALL'), status: 'LOST' });
    }).toThrow(new DomainError('CALCULATION_STAGE_INVALID'));
  });
  it('возврат с 1.8 на 1.7 запрещён до отдельного утверждения', () => {
    expect(() =>
      returnDeal(open('CONTRACT_APPROVAL'), 'Доработать КП'),
    ).toThrow('DOCUMENT_RETURN_NOT_APPROVED');
    expect(() => returnDeal(open(), 'Причина')).toThrow();
    expect(() => returnDeal(open('CONTRACT_APPROVAL'), ' ')).toThrow();
  });
});

describe('Журнал сделки', () => {
  it.each(DEAL_STAGES.slice(3, 7))('внешние данные на %s', (stage) => {
    expect(() => {
      assertNoteAllowed(open(stage), 'EXTERNAL_DATA');
    }).not.toThrow();
  });
  it.each(['NEW_LEAD', 'FIRST_CALL', 'CONTRACT_APPROVAL'] as const)(
    'внешние данные запрещены на %s',
    (stage) => {
      expect(() => {
        assertNoteAllowed(open(stage), 'EXTERNAL_DATA');
      }).toThrow(new DomainError('DEAL_NOTE_EXTERNAL_STAGE'));
    },
  );
  it('закрытую сделку не дополняют', () => {
    expect(() => {
      assertNoteAllowed({ ...open(), status: 'LOST' }, 'COMMENT');
    }).toThrow(new DomainError('DEAL_CLOSED'));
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
