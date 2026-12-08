import {
  businessDayStart,
  addDays,
  businessDateToUtc,
  firstDayOfMonth,
  isBusinessDate,
  toBusinessDate,
  utcToBusinessDate,
} from './business-date';
import { FixedClock } from './clock';

describe('business dates (Asia/Almaty, UTC+5)', () => {
  it('в 01:00 по Алматы уже следующий день, хотя в UTC ещё предыдущий', () => {
    const instant = new Date('2026-11-30T20:00:00Z');

    expect(toBusinessDate(instant)).toBe('2026-12-01');
    expect(toBusinessDate(instant, 'UTC')).toBe('2026-11-30');
  });

  it.each(['2026-01-01', '2026-12-31', '2028-02-29'])(
    'дата %s сохраняется в колонке date и читается без сдвига дня',
    (date) => {
      const stored = businessDateToUtc(date);

      expect(stored.toISOString()).toBe(`${date}T00:00:00.000Z`);
      expect(utcToBusinessDate(stored)).toBe(date);
    },
  );

  it('не сохраняет несуществующую дату', () => {
    expect(() => businessDateToUtc('2026-02-30')).toThrow(RangeError);
  });

  it('берёт «сейчас» из Clock', () => {
    const clock = new FixedClock(new Date('2026-12-31T19:30:00Z'));

    expect(toBusinessDate(clock.now())).toBe('2027-01-01');
  });

  it('прибавляет и вычитает дни через границы месяца и года', () => {
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04');
    expect(addDays('2026-03-01', -5)).toBe('2026-02-24');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('находит первое число месяца для месяца начисления', () => {
    expect(firstDayOfMonth('2026-11-29')).toBe('2026-11-01');
  });

  it.each([
    ['2026-02-29', false],
    ['2028-02-29', true],
    ['2026-13-01', false],
    ['26-01-01', false],
    ['2026-1-01', false],
  ])('валидирует дату %s', (value, expected) => {
    expect(isBusinessDate(value)).toBe(expected);
  });

  it('отклоняет некорректную дату в вычислениях', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
  });
  it('начало бизнес-дня в Алматы — 19:00 UTC предыдущих суток', () => {
    expect(businessDayStart('2026-12-08').toISOString()).toBe(
      '2026-12-07T19:00:00.000Z',
    );
  });
});
