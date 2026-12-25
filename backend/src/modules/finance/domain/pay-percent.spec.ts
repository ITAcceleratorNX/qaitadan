import {
  type PercentChoice,
  type PercentRule,
  type PercentVolume,
  effectiveChoice,
  payPercent,
} from './pay-percent';

const rule = (
  payPercentSource: PercentRule['payPercentSource'],
  overLimitRule: PercentRule['overLimitRule'] = 'CAP_AT_100',
): PercentRule => ({ payPercentSource, overLimitRule });
const reels = (
  personalPlan: string | null,
  accepted: string,
  contractPlan: string | null = '20',
): PercentVolume => ({
  workUnitId: 'reel',
  contractPlan,
  personalPlan,
  accepted,
});
const choice = (
  source: PercentChoice['source'],
  percent: string | null = null,
): PercentChoice => ({
  id: 'c',
  versionNo: 1,
  source,
  percent,
  reason: 'Согласовано',
});
const ready = (source: string, measured: string, payable = measured) => ({
  readiness: 'READY',
  source,
  measured,
  payable,
});
const gap = (
  reason: string,
  source: string | null,
  measured: string | null = null,
) => ({ readiness: 'NEEDS_CLARIFICATION', reason, source, measured });

describe('payPercent', () => {
  it('источник не выбран — пропуск, а не ноль и не 100 %', () => {
    expect(payPercent(rule(null), null, [reels('12', '9')])).toEqual(
      gap('PAY_PERCENT_SOURCE_NOT_SET', null),
    );
  });

  it('процент не применяется — объёмы не важны', () => {
    expect(payPercent(rule('NOT_APPLIED'), null, [])).toEqual({
      readiness: 'NOT_APPLICABLE',
    });
  });

  it('пример ТЗ: 12 из 20, принято 9 — выполнение 75 %, доля 60 %', () => {
    const volumes = [reels('12', '9')];
    expect(payPercent(rule('PLAN_COMPLETION'), null, volumes)).toEqual(
      ready('PLAN_COMPLETION', '75'),
    );
    expect(payPercent(rule('VOLUME_SHARE'), null, volumes)).toEqual(
      ready('VOLUME_SHARE', '60'),
    );
  });

  it('план 8, факт 10: измерено 125 %, оплата — по правилу превышения', () => {
    const volumes = [reels('8', '10')];
    expect(payPercent(rule('PLAN_COMPLETION'), null, volumes)).toEqual(
      ready('PLAN_COMPLETION', '125', '100'),
    );
    expect(
      payPercent(rule('PLAN_COMPLETION', 'ACTUAL'), null, volumes),
    ).toEqual(ready('PLAN_COMPLETION', '125'));
    expect(payPercent(rule('PLAN_COMPLETION', null), null, volumes)).toEqual(
      gap('OVER_LIMIT_RULE_NOT_SET', 'PLAN_COMPLETION', '125'),
    );
  });

  it('правило превышения не нужно, пока факт не выше плана', () => {
    expect(
      payPercent(rule('PLAN_COMPLETION', null), null, [reels('8', '8')]),
    ).toEqual(ready('PLAN_COMPLETION', '100'));
  });

  it('ничего не принято — согласованный ноль, а нулевой план — пропуск', () => {
    expect(
      payPercent(rule('PLAN_COMPLETION'), null, [reels('8', '0')]),
    ).toEqual(ready('PLAN_COMPLETION', '0'));
    for (const volumes of [[], [reels(null, '0')], [reels('0', '3')]])
      expect(payPercent(rule('PLAN_COMPLETION'), null, volumes)).toEqual(
        gap('PLAN_IS_ZERO', 'PLAN_COMPLETION'),
      );
  });

  it('позиции одной единицы складываются, разных — нет', () => {
    expect(
      payPercent(rule('PLAN_COMPLETION'), null, [
        reels('4', '4'),
        reels('4', '2'),
      ]),
    ).toEqual(ready('PLAN_COMPLETION', '75'));
    expect(
      payPercent(rule('PLAN_COMPLETION'), null, [
        reels('4', '4'),
        { ...reels('2', '1'), workUnitId: 'shoot' },
      ]),
    ).toEqual(gap('PERCENT_UNITS_DIFFER', 'PLAN_COMPLETION'));
  });

  it('ручной процент: введён, ноль и не введён — три разных ответа', () => {
    const manual = rule('MANUAL');
    expect(payPercent(manual, choice('MANUAL', '62.5000'), [])).toEqual(
      ready('MANUAL', '62.5'),
    );
    expect(payPercent(manual, choice('MANUAL', '0'), [])).toEqual(
      ready('MANUAL', '0'),
    );
    expect(payPercent(manual, null, [])).toEqual(
      gap('PAY_PERCENT_NOT_SET', 'MANUAL'),
    );
  });

  it('выбор в назначении важнее правила условий, пустой — возвращает правило', () => {
    const volumes = [reels('12', '9')];
    expect(
      payPercent(rule('NOT_APPLIED'), choice('VOLUME_SHARE'), volumes),
    ).toEqual(ready('VOLUME_SHARE', '60'));
    expect(payPercent(rule('PLAN_COMPLETION'), choice(null), volumes)).toEqual(
      ready('PLAN_COMPLETION', '75'),
    );
  });
});

describe('effectiveChoice', () => {
  const manual = choice('MANUAL', '80');

  it('решение этого периода важнее прошлого', () => {
    expect(effectiveChoice(choice(null), manual, 'CARRY_OVER')).toEqual(
      choice(null),
    );
  });

  it('ручной процент переносится, только если так настроено', () => {
    expect(effectiveChoice(null, manual, 'CARRY_OVER')).toEqual(manual);
    expect(effectiveChoice(null, manual, 'REENTER')).toEqual(choice('MANUAL'));
  });

  it('выбранный источник действует и в следующем периоде', () => {
    const share = choice('VOLUME_SHARE');
    expect(effectiveChoice(null, share, 'REENTER')).toEqual(share);
    expect(effectiveChoice(null, null, 'REENTER')).toBeNull();
  });
});
