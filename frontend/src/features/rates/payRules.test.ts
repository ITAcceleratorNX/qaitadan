import { NO_PAY_RULES, USUAL_RATE } from '../../test/paymentTerm';
import {
  checkPayRules,
  initialPayRules,
  missingRules,
  payRulesBody,
  savedPayRules,
} from './payRules';

const RATE = { ...USUAL_RATE, scheme: 'PER_PROJECT' as const };
const COMMISSION = { ...NO_PAY_RULES, scheme: 'COMMISSION' as const };

describe('правила оплаты в форме', () => {
  it('отправляет только правила своей схемы', () => {
    const rules = { ...initialPayRules(), commissionPercent: '5' };
    expect(payRulesBody({ ...rules, scheme: 'FIXED' })).toEqual({
      rateBasis: null,
      payPercentSource: null,
      overLimitRule: null,
      commissionPercent: null,
      commissionBase: null,
      commissionEvent: null,
      commissionOnProlongation: null,
    });
    expect(payRulesBody({ ...rules, scheme: 'PER_PROJECT' })).toMatchObject({
      rateBasis: 'CONTRACT_PERIOD',
      payPercentSource: 'NOT_APPLIED',
      overLimitRule: null,
      commissionPercent: null,
    });
  });

  it('правило выше 100 % уходит только вместе с процентом', () => {
    expect(
      payRulesBody({
        ...initialPayRules(),
        payPercentSource: 'PLAN_COMPLETION',
        scheme: 'PER_PROJECT',
      }),
    ).toMatchObject({ overLimitRule: 'CAP_AT_100' });
  });

  it('«Уточнить позже» — это null, а запятая в проценте допустима', () => {
    expect(
      payRulesBody({
        ...initialPayRules(),
        scheme: 'COMMISSION',
        commissionPercent: '5,5',
        commissionEvent: '',
      }),
    ).toMatchObject({
      commissionPercent: '5.5',
      commissionBase: 'CONFIRMED_AMOUNT',
      commissionEvent: null,
      commissionOnProlongation: false,
    });
  });

  it('сохранённый пропуск остаётся пропуском при новой версии', () => {
    expect(savedPayRules({ ...RATE, rateBasis: null })).toMatchObject({
      rateBasis: '',
      payPercentSource: 'NOT_APPLIED',
    });
    expect(savedPayRules(COMMISSION)).toMatchObject({
      commissionBase: '',
      commissionOnProlongation: '',
    });
  });

  it.each([
    ['', 'Укажите процент'],
    ['101', 'От 0 до 100, до 4 знаков после запятой'],
    ['-5', 'От 0 до 100, до 4 знаков после запятой'],
    ['0', undefined],
    ['100', undefined],
  ])('процент комиссии «%s»: %s', (commissionPercent, expected) => {
    const messages: string[] = [];
    checkPayRules(
      { ...initialPayRules(), scheme: 'COMMISSION', commissionPercent },
      (_, message) => {
        messages.push(message);
      },
    );
    expect(messages[0]).toBe(expected);
  });

  it('называет, чего не хватает для расчёта', () => {
    expect(missingRules(RATE)).toEqual([]);
    expect(
      missingRules({
        ...RATE,
        rateBasis: null,
        payPercentSource: 'PLAN_COMPLETION',
      }),
    ).toEqual(['период ставки', 'правило выше 100 %']);
    expect(missingRules(COMMISSION)).toEqual([
      'база комиссии',
      'событие комиссии',
      'комиссия за продление',
    ]);
    expect(missingRules({ ...NO_PAY_RULES, scheme: 'FIXED' })).toEqual([]);
  });
});
