import {
  DEC,
  NOV,
  runA,
  sum,
} from '../../../../../test/support/adwave-control-november';
import { toTenge } from './month-summary';

/**
 * Контрольный расчёт за ноябрь 2026, прогон А (ТЗ 2.2 §11): исторические суммы за полный
 * период уже включают компоненты, поэтому на вход идут готовые суммы. Т — таргетологи,
 * Л — тимлиды. Проверяются дни, части по ролям и итоги до корректировок.
 */
describe('AdWave: контрольный прогон А за ноябрь 2026 (ТЗ 2.2 §11)', () => {
  const run = runA();
  const parts = run.flatMap((r) => r.split.parts);

  it('оплачиваемые дни ноября и рабочие дни полного срока совпадают с таблицей', () => {
    for (const { name, novDays, periodDays, split } of run) {
      expect([name, split.periodDays]).toEqual([name, periodDays]);
      const november = split.parts.filter((p) => p.month === NOV);
      for (const p of november) expect([name, p.days]).toEqual([name, novDays]);
    }
  });

  it('22 проекта, 38 начислений; ноябрь 1 469 879 ₸, остаток на декабрь 749 740 ₸', () => {
    expect(run).toHaveLength(22);
    expect(new Set(parts.map((p) => p.assignmentId)).size).toBe(38);
    expect(toTenge(sum(parts.filter((p) => p.month === NOV)))).toBe('1469879');
    expect(toTenge(sum(parts.filter((p) => p.month === DEC)))).toBe('749740');
  });

  it.each([
    ['L1', '284932'],
    ['L2', '180773'],
    ['T1', '73019'],
    ['T2', '252985'],
    ['T3', '379656'],
    ['T4', '190152'],
    ['T5', '56000'],
    ['T6', '52364'],
  ])('части ноября %s — %s ₸ (столбец «Части» §12)', (code, expected) => {
    const own = parts.filter((p) => p.employeeId === code && p.month === NOV);
    expect(toTenge(sum(own))).toBe(expected);
  });

  it('A4: декабрьская часть равна нулю после расторжения', () => {
    const a4 = run.find((r) => r.name === 'A4');
    expect(a4?.split.parts.filter((p) => p.month === DEC)).toEqual([]);
  });
});
