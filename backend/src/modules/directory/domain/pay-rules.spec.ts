import { continuePayRules, type PayRules, resolvePayRules } from './pay-rules';

const NONE: PayRules = {
  rateBasis: null,
  payPercentSource: null,
  overLimitRule: null,
  commissionPercent: null,
  commissionBase: null,
  commissionEvent: null,
  commissionOnProlongation: null,
};

describe('правила оплаты', () => {
  it('без новых полей ставка считается как раньше', () => {
    expect(resolvePayRules('PER_PROJECT', {})).toEqual({
      ...NONE,
      rateBasis: 'CONTRACT_PERIOD',
      payPercentSource: 'NOT_APPLIED',
    });
    expect(resolvePayRules('FIXED', {})).toEqual(NONE);
  });

  it('переданный null — «не выбрано», а не значение по умолчанию', () => {
    expect(
      resolvePayRules('PER_PROJECT', {
        rateBasis: null,
        payPercentSource: null,
      }),
    ).toEqual(NONE);
  });

  it('правило выше 100 % есть только у ставки с процентом', () => {
    expect(
      resolvePayRules('PER_PROJECT', {
        payPercentSource: 'PLAN_COMPLETION',
        overLimitRule: 'CAP_AT_100',
      }),
    ).toMatchObject({ overLimitRule: 'CAP_AT_100' });
    expect(
      resolvePayRules('PER_PROJECT', { overLimitRule: 'CAP_AT_100' }),
    ).toBeNull();
  });

  it.each([
    ['FIXED', { rateBasis: 'MONTH' }],
    ['PER_UNIT', { payPercentSource: 'MANUAL' }],
    ['PER_PROJECT', { commissionPercent: '5' }],
    ['COMMISSION', {}],
    ['COMMISSION', { commissionPercent: '100.5' }],
    ['COMMISSION', { commissionPercent: '-1' }],
    ['COMMISSION', { commissionPercent: '5', rateBasis: 'MONTH' }],
  ] as const)('отклоняет поля чужой схемы: %s %o', (scheme, input) => {
    expect(resolvePayRules(scheme, input)).toBeNull();
  });

  it('комиссию без базы и события можно сохранить: их уточнят позже', () => {
    expect(resolvePayRules('COMMISSION', { commissionPercent: '0' })).toEqual({
      ...NONE,
      commissionPercent: '0',
    });
  });

  it('новая версия без этих полей продолжает прежние правила', () => {
    const before = {
      ...NONE,
      scheme: 'PER_PROJECT' as const,
      rateBasis: 'MONTH' as const,
      payPercentSource: 'MANUAL' as const,
      overLimitRule: 'ACTUAL' as const,
    };
    expect(continuePayRules(before, 'PER_PROJECT', {})).toMatchObject({
      rateBasis: 'MONTH',
      payPercentSource: 'MANUAL',
      overLimitRule: 'ACTUAL',
    });
    expect(
      continuePayRules(before, 'PER_PROJECT', {
        payPercentSource: 'NOT_APPLIED',
      }),
    ).toMatchObject({ payPercentSource: 'NOT_APPLIED', overLimitRule: null });
    expect(continuePayRules(before, 'FIXED_PLUS_PER_PROJECT', {})).toEqual({});
  });
});
