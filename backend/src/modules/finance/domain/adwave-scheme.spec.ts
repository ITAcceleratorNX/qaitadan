import {
  PROJECT_COMPONENTS,
  validateScheme,
  type SchemeContent,
} from './adwave-scheme';

const base = (): SchemeContent => ({
  roleCode: 'TEAM_LEAD',
  components: PROJECT_COMPONENTS.map((code) =>
    code === 'FIXED'
      ? { code, state: 'SET', amount: '0' }
      : { code, state: 'NOT_APPLICABLE' },
  ),
  tiers: [
    { lower: 1, upper: 7, amount: '250000' },
    { lower: 8, upper: null, amount: '330000.00' },
  ],
});
describe('Схемы оплаты AdWave', () => {
  it('публикует явный ноль и неприменимые компоненты', () => {
    expect(() => {
      validateScheme(base(), true);
    }).not.toThrow();
  });
  it.each(['RENEWAL_LEFT', 'QUALITY_LEFT'])(
    'без суммы «если клиент ушёл» (%s) публикация отклоняется',
    (code) => {
      const data = base();
      data.components = data.components.filter((c) => c.code !== code);
      expect(() => {
        validateScheme(data);
      }).not.toThrow();
      expect(() => {
        validateScheme(data, true);
      }).toThrow();
    },
  );
  it('сохраняет пропуск и разрыв шкалы только в черновике', () => {
    const data = base();
    data.components[0] = { code: 'FIXED', state: 'NEEDS_CLARIFICATION' };
    data.tiers[1] = { lower: 9, upper: null, amount: '330000.00' };
    expect(() => {
      validateScheme(data);
    }).not.toThrow();
    expect(() => {
      validateScheme(data, true);
    }).toThrow();
  });
  it.each(['-1', '1.234', '0.000', '1e4'])(
    'отклоняет сумму %s без округления',
    (amount) => {
      const s = base();
      s.components[0] = { code: 'FIXED', state: 'SET', amount };
      expect(() => {
        validateScheme(s);
      }).toThrow();
    },
  );
  it.each(['101', '99.00001', '100.0001'])(
    'отклоняет процент %s',
    (percent) => {
      const s = base();
      s.components = s.components.map((c) =>
        c.code === 'KPI_PERCENT' ? { ...c, state: 'SET', percent } : c,
      );
      expect(() => {
        validateScheme(s);
      }).toThrow();
    },
  );
  it('проверяет пересечения, верхнюю границу и отсутствие правила для нуля проектов', () => {
    for (const tiers of [
      [{ lower: 0, amount: '0' }],
      [{ lower: 1, upper: 7, amount: '2' }],
      [
        { lower: 1, upper: 5, amount: '2' },
        { lower: 5, amount: '3' },
      ],
    ])
      expect(() => {
        validateScheme({ ...base(), tiers }, true);
      }).toThrow();
  });
  it('требует грейд и непрерывную шкалу от 0 до 15', () => {
    const s: SchemeContent = {
      ...base(),
      roleCode: 'TARGETOLOGIST',
      grade: 'MIDDLE',
      tiers: [{ lower: 0, upper: 15, percent: '100.0000' }],
    };
    expect(() => {
      validateScheme(s, true);
    }).not.toThrow();
    expect(() => {
      validateScheme({ ...s, grade: null }, true);
    }).toThrow();
    expect(() => {
      validateScheme(
        { ...s, tiers: [{ lower: 1, upper: 15, percent: '100' }] },
        true,
      );
    }).toThrow();
  });
  it('отделяет персональный процент копирайтера от шаблонных бонусов', () => {
    expect(() => {
      validateScheme(
        { roleCode: 'COPYWRITER', tiers: [], components: [] },
        true,
      );
    }).not.toThrow();
    expect(() => {
      validateScheme({ ...base(), roleCode: 'COPYWRITER' }, true);
    }).toThrow();
  });
});
