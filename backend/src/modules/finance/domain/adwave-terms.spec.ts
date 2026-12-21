import { DomainError } from '../../../platform/errors/domain-error';
import {
  type Component,
  PROJECT_COMPONENTS,
  inComponentOrder,
} from './adwave-scheme';
import {
  COPYWRITER_PERCENT,
  missingValues,
  overrides,
  termCodes,
  validateTerms,
} from './adwave-terms';

const SERVICE = '00000000-0000-4000-8000-000000000001';

/** Все компоненты проектной части заданы: TikTok — с услугой, KPI — процентом. */
const full = (): Component[] =>
  PROJECT_COMPONENTS.map((code) =>
    code === 'KPI_PERCENT'
      ? { code, state: 'SET', percent: '5' }
      : code === 'TIKTOK'
        ? { code, state: 'SET', amount: '5000', serviceId: SERVICE }
        : { code, state: 'SET', amount: '10000' },
  );

const rejectedField = (run: () => void) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return (error as DomainError).details?.field;
  }
  throw new Error('validation passed');
};

describe('условия сотрудника AdWave', () => {
  it('у копирайтера единственный компонент — процент от суммы проекта', () => {
    expect(termCodes('COPYWRITER')).toEqual([COPYWRITER_PERCENT]);
    expect(termCodes('TEAM_LEAD')).toEqual(PROJECT_COMPONENTS);
    expect(() => {
      validateTerms({
        roleCode: 'COPYWRITER',
        values: [{ code: COPYWRITER_PERCENT, state: 'SET', percent: '4' }],
      });
    }).not.toThrow();
  });

  it('принимает полные условия таргетолога с грейдом и тимлида без грейда', () => {
    expect(() => {
      validateTerms({
        roleCode: 'TARGETOLOGIST',
        grade: 'MIDDLE',
        values: full(),
      });
    }).not.toThrow();
    expect(() => {
      validateTerms({ roleCode: 'TEAM_LEAD', grade: null, values: full() });
    }).not.toThrow();
  });

  it('грейд нужен только таргетологу', () => {
    expect(
      rejectedField(() => {
        validateTerms({ roleCode: 'TARGETOLOGIST', values: full() });
      }),
    ).toBe('grade');
    expect(
      rejectedField(() => {
        validateTerms({
          roleCode: 'TEAM_LEAD',
          grade: 'SENIOR',
          values: full(),
        });
      }),
    ).toBe('grade');
  });

  it('«Требует уточнения» и «Не применяется» допустимы, но без значения', () => {
    const values = full().map((row): Component =>
      row.code === 'RENEWAL'
        ? { code: row.code, state: 'NEEDS_CLARIFICATION' }
        : row.code === 'TEMP_RENEWAL'
          ? { code: row.code, state: 'NOT_APPLICABLE' }
          : row,
    );
    expect(() => {
      validateTerms({ roleCode: 'TEAM_LEAD', values });
    }).not.toThrow();
    expect(missingValues(values)).toEqual(['RENEWAL']);

    const withValue = values.map((row): Component =>
      row.code === 'RENEWAL' ? { ...row, amount: '18000' } : row,
    );
    expect(
      rejectedField(() => {
        validateTerms({ roleCode: 'TEAM_LEAD', values: withValue });
      }),
    ).toBe('values.RENEWAL');
  });

  it('отклоняет чужой, повторный и пропущенный компонент', () => {
    const values = full();
    expect(
      rejectedField(() => {
        validateTerms({
          roleCode: 'TEAM_LEAD',
          values: [...values, { code: 'BONUS', state: 'SET', amount: '1' }],
        });
      }),
    ).toBe('values.BONUS');
    expect(
      rejectedField(() => {
        validateTerms({
          roleCode: 'TEAM_LEAD',
          values: [...values, values[0] as Component],
        });
      }),
    ).toBe('values.FIXED');
    expect(
      rejectedField(() => {
        validateTerms({ roleCode: 'TEAM_LEAD', values: values.slice(1) });
      }),
    ).toBe('values.FIXED');
  });

  it('услуга указывается только у доплаты TikTok и обязательна для неё', () => {
    const withService = full().map((row) =>
      row.code === 'FIXED' ? { ...row, serviceId: SERVICE } : row,
    );
    expect(
      rejectedField(() => {
        validateTerms({ roleCode: 'TEAM_LEAD', values: withService });
      }),
    ).toBe('values.FIXED.serviceId');

    const noService = full().map((row) =>
      row.code === 'TIKTOK' ? { ...row, serviceId: null } : row,
    );
    expect(
      rejectedField(() => {
        validateTerms({ roleCode: 'TEAM_LEAD', values: noService });
      }),
    ).toBe('values.TIKTOK.serviceId');
  });

  it('сумма задаётся в тенге, KPI — процентом; иначе ошибка поля', () => {
    const percentAsAmount = full().map((row) =>
      row.code === 'KPI_PERCENT'
        ? { code: row.code, state: 'SET' as const, amount: '5' }
        : row,
    );
    expect(
      rejectedField(() => {
        validateTerms({ roleCode: 'TEAM_LEAD', values: percentAsAmount });
      }),
    ).toBe('values.KPI_PERCENT');

    const badAmount = full().map((row) =>
      row.code === 'FIXED' ? { ...row, amount: '1.234' } : row,
    );
    expect(
      rejectedField(() => {
        validateTerms({ roleCode: 'TEAM_LEAD', values: badAmount });
      }),
    ).toBe('values.FIXED');
  });

  it('ручные значения сравниваются с шаблоном как числа', () => {
    const template: Component[] = [
      { code: 'FIXED', state: 'SET', amount: '30000.00' },
      { code: 'RENEWAL', state: 'SET', amount: '18000' },
      { code: 'TIKTOK', state: 'SET', amount: '5000', serviceId: SERVICE },
    ];
    const values: Component[] = [
      { code: 'FIXED', state: 'SET', amount: '030000' },
      { code: 'RENEWAL', state: 'SET', amount: '20000' },
      { code: 'TIKTOK', state: 'SET', amount: '5000', serviceId: null },
      { code: 'THIRD_PERIOD', state: 'NOT_APPLICABLE' },
    ];
    expect(Object.fromEntries(overrides(values, template))).toEqual({
      FIXED: false,
      RENEWAL: true,
      TIKTOK: true,
      THIRD_PERIOD: true,
    });
    expect([...overrides(values, null).values()]).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it('компоненты идут в порядке формы, неизвестные — в конце', () => {
    const rows = [
      { code: 'UNKNOWN' },
      { code: 'KPI_PERCENT' },
      { code: 'FIXED' },
      { code: 'TIKTOK' },
    ];
    expect(inComponentOrder(rows).map(({ code }) => code)).toEqual([
      'FIXED',
      'TIKTOK',
      'KPI_PERCENT',
      'UNKNOWN',
    ]);
  });
});
