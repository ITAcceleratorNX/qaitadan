import { MoneyDecimal } from '../../../../platform/money/money';
import { period } from '../../../../../test/support/adwave-payroll';
import { toTenge } from './month-summary';
import { payCalendar } from './pay-calendar';
import { refundAmount, splitPeriod, type Participation } from './participation';

const weekdays = payCalendar('WEEKDAYS');

const sumParts = (parts: readonly { amount: string }[]) =>
  parts.reduce((s, p) => s.plus(p.amount), new MoneyDecimal(0));

const member = (overrides: Partial<Participation>): Participation => ({
  assignmentId: 'a-1',
  employeeId: 'e-1',
  roleCode: 'TARGETOLOGIST',
  validFrom: '2026-11-01',
  validTo: null,
  sharePercent: '100',
  fullAmount: '70000',
  ...overrides,
});

const amounts = (parts: readonly { month: string; amount: string }[]) =>
  parts.map((p) => [p.month, toTenge(p.amount)]);

describe('AdWave: рабочие дни, доли и передача (ТЗ 2.2 §5)', () => {
  it('07: «Пифагор» — передача с 19.11, части 15 810 + 31 619 + 35 571 = 83 000', () => {
    const facts = period({ startsOn: '2026-11-13', endsOn: '2026-12-12' });
    const { parts, periodDays } = splitPeriod(
      facts,
      [
        member({
          assignmentId: 'first',
          employeeId: 'first',
          validFrom: '2026-11-13',
          validTo: '2026-11-18',
          fullAmount: '83000',
        }),
        member({
          assignmentId: 'next',
          employeeId: 'next',
          validFrom: '2026-11-19',
          fullAmount: '83000',
        }),
      ],
      weekdays,
    );
    expect(periodDays).toBe(21);
    expect(parts.map((p) => [p.employeeId, p.days, toTenge(p.amount)])).toEqual(
      [
        ['first', 4, '15810'],
        ['next', 8, '31619'],
        ['next', 9, '35571'],
      ],
    );
    const total = sumParts(parts);
    expect(toTenge(total)).toBe('83000');
  });

  it('07: A4 — расторжение 16.11 с возвратом: 35 619 ₸ за 11/21 дня, возврат 142 857 ₸', () => {
    const facts = period({ isRefund: true, terminatedOn: '2026-11-16' });
    const { parts, periodDays } = splitPeriod(
      facts,
      [member({ fullAmount: '68000' })],
      weekdays,
    );
    expect(periodDays).toBe(21);
    expect(amounts(parts)).toEqual([['2026-11-01', '35619']]);
    const refund = refundAmount(facts, weekdays);
    expect(refund).toMatchObject({ paidDays: 11, periodDays: 21 });
    expect(toTenge(refund?.amount ?? '0')).toBe('142857');
  });

  it('06: 10 рабочих дней, двое по 50 % — по 35 000 ₸; больше 100 % блокирует роль', () => {
    const facts = period({ startsOn: '2026-11-16', endsOn: '2026-11-27' });
    const half = [
      member({ assignmentId: 'a', employeeId: 'a', sharePercent: '50' }),
      member({ assignmentId: 'b', employeeId: 'b', sharePercent: '50' }),
    ];
    const ok = splitPeriod(facts, half, weekdays);
    expect(ok.periodDays).toBe(10);
    expect(amounts(ok.parts)).toEqual([
      ['2026-11-01', '35000'],
      ['2026-11-01', '35000'],
    ]);
    const over = splitPeriod(
      facts,
      [
        ...half,
        member({ assignmentId: 'c', employeeId: 'c', sharePercent: '10' }),
      ],
      weekdays,
    );
    expect(over.parts).toHaveLength(0);
    expect(over.issues).toContainEqual({
      code: 'SHARE_EXCEEDED',
      roleCode: 'TARGETOLOGIST',
    });
  });

  it('смена доли в месяце: 5 дней по 50 % и 5 по 100 % от 70 000 за 20 дней = 26 250 ₸', () => {
    const facts = period({ startsOn: '2026-11-02', endsOn: '2026-11-27' });
    const { parts, periodDays } = splitPeriod(
      facts,
      [
        member({
          assignmentId: 'x',
          validFrom: '2026-11-02',
          validTo: '2026-11-06',
          sharePercent: '50',
        }),
        member({
          assignmentId: 'y',
          validFrom: '2026-11-09',
          validTo: '2026-11-13',
        }),
      ],
      weekdays,
    );
    expect(periodDays).toBe(20);
    const total = sumParts(parts);
    expect(total.toString()).toBe('26250');
  });

  it('14: смена месяца на выходных — первый рабочий день нового месяца входит в перенос', () => {
    // 31.10.2026 — суббота, 01.11 — воскресенье, 02.11 — понедельник
    const facts = period({ startsOn: '2026-10-19', endsOn: '2026-11-17' });
    const { parts, periodDays } = splitPeriod(
      facts,
      [member({ validFrom: '2026-10-19' })],
      weekdays,
    );
    expect(parts.map((p) => [p.month, p.from, p.days])).toEqual([
      ['2026-10-01', '2026-10-19', 10],
      ['2026-11-01', '2026-11-01', 12],
    ]);
    expect(parts.reduce((s, p) => s + p.days, 0)).toBe(periodDays);
  });

  it('расторжение без возврата — период оплачивается целиком, как в таблице учёта', () => {
    const { parts, issues, workEndsOn } = splitPeriod(
      period({ terminatedOn: '2026-11-16' }),
      [member({})],
      weekdays,
    );
    expect(issues).toEqual([]);
    expect(workEndsOn).toBe(period({}).endsOn);
    expect(parts.map((p) => p.days)).toEqual([21]);
  });

  it('расторжение с возвратом — оплата до даты расторжения', () => {
    const { workEndsOn, issues } = splitPeriod(
      period({ terminatedOn: '2026-11-16', isRefund: true }),
      [member({})],
      weekdays,
    );
    expect(issues).toEqual([]);
    expect(workEndsOn).toBe('2026-11-16');
  });

  it('приостановка — вопрос по периоду, даты не меняются', () => {
    const { parts, issues } = splitPeriod(
      period({ suspendedOn: '2026-11-16' }),
      [member({})],
      weekdays,
    );
    expect(issues).toContainEqual({ code: 'SUSPENSION_RULE_MISSING' });
    expect(parts.map((p) => p.days)).toEqual([21]);
  });

  it('нулевой знаменатель требует уточнения', () => {
    const { parts, issues } = splitPeriod(
      period({ startsOn: '2026-11-07', endsOn: '2026-11-08' }),
      [member({})],
      weekdays,
    );
    expect(parts).toHaveLength(0);
    expect(issues).toContainEqual({ code: 'CALENDAR_ZERO_DAYS' });
  });

  it('рабочий календарь учитывает праздники, режим сверки — нет', () => {
    const holidays = [{ day: '2026-11-02', isWorking: false }];
    const facts = period({});
    expect(splitPeriod(facts, [member({})], weekdays).periodDays).toBe(21);
    expect(
      splitPeriod(facts, [member({})], payCalendar('PRODUCTION', holidays))
        .periodDays,
    ).toBe(20);
  });
});
