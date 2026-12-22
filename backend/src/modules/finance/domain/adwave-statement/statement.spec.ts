import { DomainError } from '../../../../platform/errors/domain-error';
import {
  allowedActions,
  blockers,
  exportFileName,
  isLocked,
  nextStatus,
  type Abilities,
} from './statement';

const ALL: Abilities = {
  prepare: true,
  approve: true,
  close: true,
  export: true,
  fullAccess: true,
};
const READY = {
  runCurrent: true,
  runStale: false,
  runIssues: 0,
  totalsMatch: true,
};

describe('Ведомость AdWave: статусы и переходы', () => {
  it('черновик → проверка → утверждена → закрыта; с проверки — возврат', () => {
    expect(nextStatus('SUBMIT', 'DRAFT')).toBe('ON_REVIEW');
    expect(nextStatus('RETURN', 'ON_REVIEW')).toBe('DRAFT');
    expect(nextStatus('APPROVE', 'ON_REVIEW')).toBe('APPROVED');
    expect(nextStatus('CLOSE', 'APPROVED')).toBe('CLOSED');
  });

  it.each([
    ['APPROVE', 'DRAFT'],
    ['CLOSE', 'ON_REVIEW'],
    ['CLOSE', 'CLOSED'],
    ['SUBMIT', 'APPROVED'],
    ['RETURN', 'APPROVED'],
  ] as const)('%s из %s запрещён', (action, status) => {
    expect(() => nextStatus(action, status)).toThrow(DomainError);
  });

  it('утверждённая и закрытая ведомость не меняется', () => {
    expect(isLocked('APPROVED')).toBe(true);
    expect(isLocked('CLOSED')).toBe(true);
    expect(isLocked('ON_REVIEW')).toBe(false);
  });

  it('замечания: устаревший запуск, нужен пересчёт, пропуски, итог не сходится', () => {
    expect(blockers(READY)).toEqual([]);
    expect(
      blockers({
        runCurrent: false,
        runStale: true,
        runIssues: 2,
        totalsMatch: false,
      }),
    ).toEqual([
      'RUN_SUPERSEDED',
      'RUN_STALE',
      'RUN_INCOMPLETE',
      'TOTALS_MISMATCH',
    ]);
  });

  it('действия зависят от статуса, прав и замечаний', () => {
    expect(allowedActions(null, ALL, false)).toEqual(['FORM']);
    expect(allowedActions('DRAFT', ALL, false)).toEqual([
      'FORM',
      'SUBMIT',
      'EXPORT',
    ]);
    expect(allowedActions('DRAFT', ALL, true)).toEqual(['FORM', 'EXPORT']);
    expect(allowedActions('ON_REVIEW', ALL, false)).toEqual([
      'RETURN',
      'APPROVE',
      'EXPORT',
    ]);
    // Найдена ошибка — утвердить нельзя, вернуть можно
    expect(allowedActions('ON_REVIEW', ALL, true)).toEqual([
      'RETURN',
      'EXPORT',
    ]);
    expect(allowedActions('APPROVED', ALL, false)).toEqual(['CLOSE', 'EXPORT']);
    expect(allowedActions('CLOSED', ALL, false)).toEqual(['EXPORT']);
  });

  it('права раздельные; при доступе «свои» массовых действий нет', () => {
    const preparer = { ...ALL, approve: false, close: false, export: false };
    expect(allowedActions('ON_REVIEW', preparer, false)).toEqual([]);
    expect(allowedActions('APPROVED', { ...ALL, close: false }, false)).toEqual(
      ['EXPORT'],
    );
    expect(
      allowedActions('DRAFT', { ...ALL, fullAccess: false }, false),
    ).toEqual([]);
  });

  it('имя файла: месяц, версия и вид ведомости', () => {
    expect(exportFileName('2026-11-01', 3, 'CLOSED')).toBe(
      'AdWave_2026-11_v03_final.xlsx',
    );
    expect(exportFileName('2026-11-15', 12, 'ON_REVIEW')).toBe(
      'AdWave_2026-11_v12_draft.xlsx',
    );
  });
});
