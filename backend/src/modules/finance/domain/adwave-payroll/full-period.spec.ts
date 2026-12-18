import {
  CALCULATED_ON,
  FULL_SCORE,
  RULES,
  TEAM_LEAD,
  copywriter,
  period,
  targetologist,
} from '../../../../../test/support/adwave-payroll';
import { fullPeriodAmount, type FullPeriodInput } from './full-period';
import type { PeriodFacts, QualityDecision, RateTerms } from './types';

function calc(
  terms: RateTerms,
  facts: Partial<PeriodFacts> = {},
  quality: QualityDecision | null = { scores: FULL_SCORE, bonus: true },
  extra: Partial<FullPeriodInput> = {},
) {
  return fullPeriodAmount({
    period: period(facts),
    terms,
    quality,
    calculatedOn: CALCULATED_ON,
    rules: RULES,
    ...extra,
  });
}

const line = (result: ReturnType<typeof calc>, code: string) =>
  result.lines.find((l) => l.code === code);

describe('AdWave: начисление за полный период (ТЗ 2.2 §3, приёмка)', () => {
  it('01: Middle, первый период, качество 100 % — 70 000 ₸', () => {
    const result = calc(targetologist('MIDDLE'));
    expect(result.amount).toBe('70000');
    expect(result.complete).toBe(true);
    expect(line(result, 'THIRD_PERIOD')).toMatchObject({
      amount: '0',
      zeroReason: 'NOT_BONUS_PERIOD',
    });
    expect(line(result, 'KPI')).toMatchObject({ zeroReason: 'NO_KPI_BASE' });
  });

  it('02: Middle, временный проект, период 3 — 72 000 ₸ без пролонгации', () => {
    const result = calc(targetologist('MIDDLE'), {
      isTemporary: true,
      clientPeriodNo: 3,
    });
    expect(result.amount).toBe('72000');
    expect(line(result, 'RENEWAL')).toBeUndefined();
    expect(line(result, 'TEMP_RENEWAL')?.amount).toBe('10000');
  });

  it('03: Senior, 8 баллов — качество 15 000, итог 68 000 ₸', () => {
    const result = calc(
      targetologist('SENIOR'),
      {},
      {
        scores: [2, 2, 2, 1, 1],
        bonus: true,
      },
    );
    expect(line(result, 'QUALITY')?.amount).toBe('15000');
    expect(result.amount).toBe('68000');
  });

  it.each([
    [6, '0'],
    [7, '15000'],
    [9, '15000'],
    [10, '21000'],
    [12, '21000'],
    [13, '30000'],
    [15, '30000'],
  ])('03: границы шкалы — %i баллов дают %s ₸ (Senior)', (score, amount) => {
    const scores = [0, 0, 0, 0, 0].map((_, i) =>
      Math.min(3, Math.max(0, score - i * 3)),
    );
    const result = calc(targetologist('SENIOR'), {}, { scores, bonus: true });
    expect(line(result, 'QUALITY')?.amount).toBe(amount);
  });

  it('04: Middle, TikTok, KPI 100 000, качество запрещено — 58 000 ₸', () => {
    const result = calc(
      targetologist('MIDDLE'),
      { isTiktok: true, kpiAmount: '100000' },
      { scores: FULL_SCORE, bonus: false },
    );
    expect(result.amount).toBe('58000');
    expect(line(result, 'QUALITY')).toMatchObject({
      amount: '0',
      zeroReason: 'BONUS_DENIED',
    });
    expect(line(result, 'KPI')?.amount).toBe('5000');
  });

  it('05: Senior, период 3 — уход не по вине 69 000, по вине 45 000 ₸', () => {
    const senior = targetologist('SENIOR');
    const notOurs = calc(senior, { churn: 'NOT_OUR_FAULT', clientPeriodNo: 3 });
    expect(notOurs.amount).toBe('69000');
    expect(line(notOurs, 'RENEWAL')?.amount).toBe('9000');
    expect(line(notOurs, 'QUALITY')?.amount).toBe('15000');
    const ours = calc(senior, { churn: 'OUR_FAULT', clientPeriodNo: 3 });
    expect(ours.amount).toBe('45000');
    expect(line(ours, 'QUALITY')?.zeroReason).toBe('CHURN_OUR_FAULT');
  });

  it('05: временная ставка при уходе — 10 000 / 0 ₸ вместо пролонгации', () => {
    const senior = targetologist('SENIOR');
    const temp = { isTemporary: true, clientPeriodNo: 3 } as const;
    expect(
      line(calc(senior, { ...temp, churn: 'NOT_OUR_FAULT' }), 'TEMP_RENEWAL')
        ?.amount,
    ).toBe('10000');
    expect(
      line(calc(senior, { ...temp, churn: 'OUR_FAULT' }), 'TEMP_RENEWAL'),
    ).toMatchObject({ amount: '0', zeroReason: 'CHURN_OUR_FAULT' });
  });

  it('при уходе не по вине качество — 50 % без проверки баллов', () => {
    const result = calc(
      targetologist('SENIOR'),
      { churn: 'NOT_OUR_FAULT' },
      { scores: [0, 0, 0, 0, null], bonus: true },
    );
    expect(line(result, 'QUALITY')?.amount).toBe('15000');
    expect(result.complete).toBe(true);
  });

  it('«Астон Айса»: 13 баллов и запрет — 0 ₸ с причиной', () => {
    const result = calc(
      targetologist('MIDDLE'),
      {},
      {
        scores: [3, 3, 3, 2, 2],
        bonus: false,
      },
    );
    expect(line(result, 'QUALITY')).toMatchObject({
      amount: '0',
      zeroReason: 'BONUS_DENIED',
      details: { score: 13, bonus: false },
    });
  });

  it('нет решения о бонусе — пропуск, прочие компоненты предварительные', () => {
    const result = calc(
      targetologist('MIDDLE'),
      {},
      {
        scores: FULL_SCORE,
        bonus: null,
      },
    );
    expect(result.complete).toBe(false);
    expect(result.issues).toContainEqual({
      code: 'QUALITY_DECISION_MISSING',
      field: 'QUALITY',
    });
    expect(result.amount).toBe('48000');
  });

  it('неполная оценка — «Оценка неполная», нулевой балл считается заполненным', () => {
    const incomplete = calc(
      targetologist('MIDDLE'),
      {},
      {
        scores: [3, 3, 3, 3, null],
        bonus: true,
      },
    );
    expect(incomplete.issues).toContainEqual({
      code: 'QUALITY_INCOMPLETE',
      field: 'QUALITY',
    });
    const zeros = calc(
      targetologist('MIDDLE'),
      {},
      {
        scores: [0, 0, 0, 0, 0],
        bonus: true,
      },
    );
    expect(zeros.complete).toBe(true);
    expect(line(zeros, 'QUALITY')?.amount).toBe('0');
  });

  it('тимлид: 100 % максимума по решению, автоматически — только по правилу', () => {
    expect(
      line(calc(TEAM_LEAD, {}, { scores: null, bonus: true }), 'QUALITY')
        ?.amount,
    ).toBe('20000');
    const noDecision = calc(TEAM_LEAD, {}, null);
    expect(noDecision.issues.map((i) => i.code)).toContain(
      'QUALITY_DECISION_MISSING',
    );
    const auto = calc(TEAM_LEAD, {}, null, {
      rules: { ...RULES, teamLeadAutoQuality: true },
    });
    expect(line(auto, 'QUALITY')?.amount).toBe('20000');
  });

  it('TikTok — только для услуги «Таргет + ТикТок», тимлиду тоже', () => {
    expect(
      line(
        calc(TEAM_LEAD, { isTiktok: true }, { scores: null, bonus: true }),
        'TIKTOK',
      )?.amount,
    ).toBe('8000');
    expect(line(calc(TEAM_LEAD), 'TIKTOK')?.zeroReason).toBe(
      'SERVICE_NOT_TIKTOK',
    );
  });

  it('пропущенная ставка Junior для TikTok требует уточнения, а не 0', () => {
    const result = calc(targetologist('JUNIOR'), { isTiktok: true });
    expect(result.issues).toContainEqual({
      code: 'RATE_MISSING',
      field: 'TIKTOK',
    });
  });

  it('явно заданный 0 действителен', () => {
    const lead = calc(TEAM_LEAD, {}, { scores: null, bonus: true });
    expect(line(lead, 'FIXED')).toMatchObject({ amount: '0' });
    expect(line(lead, 'FIXED')?.issue).toBeUndefined();
  });

  it('09: копирайтер 300 000 ₸ — 4 % = 12 000, 5 % = 15 000 ₸', () => {
    const four = calc(copywriter('4'));
    expect(four.amount).toBe('12000');
    expect(four.lines.map((l) => l.code)).toEqual(['PROJECT_PERCENT']);
    expect(calc(copywriter('5')).amount).toBe('15000');
  });

  it('15: начало в будущем и нулевая сумма — 0 ₸ с причиной, пустая сумма — уточнение', () => {
    expect(
      calc(targetologist('MIDDLE'), {
        startsOn: '2026-12-05',
        endsOn: '2027-01-04',
      }),
    ).toMatchObject({
      amount: '0',
      zeroReason: 'PERIOD_NOT_STARTED',
      complete: true,
    });
    expect(calc(targetologist('MIDDLE'), { projectAmount: '0' })).toMatchObject(
      { amount: '0', zeroReason: 'PROJECT_AMOUNT_ZERO' },
    );
    const empty = calc(targetologist('MIDDLE'), { projectAmount: null });
    expect(empty.complete).toBe(false);
    expect(empty.issues[0]).toEqual({ code: 'PROJECT_AMOUNT_MISSING' });
  });

  it('13: неоднозначный номер периода — бонус не начисляется, строка помечена', () => {
    const result = calc(targetologist('MIDDLE'), { clientPeriodNo: null });
    expect(line(result, 'THIRD_PERIOD')).toMatchObject({
      amount: null,
      issue: 'CLIENT_PERIOD_AMBIGUOUS',
    });
    expect(result.amount).toBe('70000');
  });
});
