import {
  economicsFormula,
  financeDecimal,
  type EconomicsInput,
} from './economics-formula';
// Контроль B24:C29 из Excel. Только синтетические роли из §7.2 плана.
const golden: EconomicsInput = {
  checkAmount: '1800000',
  taxRate: '0.03',
  plannedProjectsCount: '5',
  avgAgencyCheck: '2560000',
  adminExpensesTotal: '4400000',
  roles: [
    {
      participates: true,
      salary: '600000',
      plannedProjects: '4',
      ratePerProject: '100000',
    },
    {
      participates: true,
      salary: '450000',
      plannedProjects: '3',
      ratePerProject: '52500',
    },
    {
      participates: true,
      salary: '700000',
      plannedProjects: '2',
      ratePerProject: '0',
    },
  ],
};
describe('Юнит-экономика, Excel B24:C29', () => {
  it('совпадает с контрольными итогами файла без переноса персональных окладов', () => {
    expect(economicsFormula(golden)).toMatchObject({
      formulaVersion: 'excel-v1',
      plannedRevenue: '12800000.00',
      fotTotal: '802500.00',
      taxAmount: '54000.00',
      adminShare: '618750.00',
      margin: '324750.00',
      marginPct: '0.1804166667',
    });
  });
  it('исходный пример плана 8 × 1 600 000 даёт ту же плановую выручку', () => {
    expect(
      economicsFormula({
        ...golden,
        plannedProjectsCount: '8',
        avgAgencyCheck: '1600000',
      }),
    ).toEqual(economicsFormula(golden));
  });
  it('исключённая роль не входит в ФОТ; при нулевой/отрицательной загрузке доля оклада равна нулю, как IF Excel', () => {
    const result = economicsFormula({
      ...golden,
      roles: [
        {
          participates: false,
          salary: '999',
          plannedProjects: '1',
          ratePerProject: '99',
        },
        {
          participates: true,
          salary: '1000',
          plannedProjects: '0',
          ratePerProject: '5',
        },
        {
          participates: true,
          salary: '1000',
          plannedProjects: '-1',
          ratePerProject: '7',
        },
      ],
    });
    expect(result.fotTotal).toBe('12.00');
    expect(result.lines[1]?.fixedShare).toBe('0.0000000000');
  });
  it('не округляет доли до суммирования', () => {
    const role = {
      participates: true,
      salary: '1',
      plannedProjects: '3',
      ratePerProject: '0',
    };
    expect(
      economicsFormula({ ...golden, roles: [role, role, role] }).fotTotal,
    ).toBe('1.00');
  });
  it('при нулевом чеке оставляет процент неопределённым, а убыток сохраняет', () => {
    expect(economicsFormula({ ...golden, checkAmount: '0' })).toMatchObject({
      margin: '-802500.00',
      marginPct: null,
      taxAmount: '0.00',
      adminShare: '0.00',
    });
  });
  it('пустая команда имеет ФОТ 0, округляет HALF_UP только итоги', () => {
    expect(
      economicsFormula({
        ...golden,
        checkAmount: '0.05',
        taxRate: '0.1',
        adminExpensesTotal: '0',
        roles: [],
      }),
    ).toMatchObject({ fotTotal: '0.00', taxAmount: '0.01', margin: '0.05' });
  });
  it.each(['0', '-1', 'NaN', 'Infinity', 'bad'])(
    'отклоняет некорректную плановую выручку %s',
    (value) => {
      expect(() =>
        economicsFormula({ ...golden, plannedProjectsCount: value }),
      ).toThrow();
      expect(() =>
        economicsFormula({ ...golden, avgAgencyCheck: value }),
      ).toThrow();
    },
  );
  it.each(['-1', '1.01'])(
    'ставка налога вне [0,1] запрещена: %s',
    (taxRate) => {
      expect(() => economicsFormula({ ...golden, taxRate })).toThrow();
    },
  );
  it.each(['NaN', 'Infinity', 'broken', '-0.01'])(
    'денежный вход %s не маскируется нулём',
    (value) => {
      expect(() => financeDecimal(value)).toThrow();
    },
  );
});
