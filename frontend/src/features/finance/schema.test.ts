import { profileBody, profileSchema, profileValues } from './schema';
import { profileFixture } from '../../test/financeProfile';

const valid = {
  ...profileValues(null),
  plannedProjectsCount: '5',
  avgAgencyCheck: '2 560 000',
  taxRate: '3',
  monthlyAdminExpenses: '0',
  reason: 'Бюджет на год',
};
const fails = (field: keyof typeof valid, value: string) =>
  !profileSchema.safeParse({ ...valid, [field]: value }).success;

describe('финансовый профиль: форма', () => {
  it('процент вводится от 0 до 100 и уходит долей', () => {
    expect(profileSchema.safeParse(valid).success).toBe(true);
    expect(profileBody(valid)).toMatchObject({
      plannedProjectsCount: 5,
      avgAgencyCheck: '2560000',
      taxRate: '0.03',
      monthlyAdminExpenses: '0',
    });
    expect(profileBody({ ...valid, taxRate: '12,5' }).taxRate).toBe('0.125');
    expect(fails('taxRate', '100.5')).toBe(true);
    expect(fails('taxRate', '-1')).toBe(true);
    expect(fails('taxRate', '0')).toBe(false);
  });

  it('средний чек больше нуля, адм. расходы не отрицательные, проекты целые', () => {
    expect(fails('avgAgencyCheck', '0')).toBe(true);
    expect(fails('monthlyAdminExpenses', '-5')).toBe(true);
    expect(fails('plannedProjectsCount', '0')).toBe(true);
    expect(fails('plannedProjectsCount', '2.5')).toBe(true);
  });

  it('новая версия начинается со значений действующей, налог — процентом', () => {
    const values = profileValues(
      profileFixture({ effectiveFrom: '2020-01-01' }),
    );
    expect(values).toMatchObject({
      plannedProjectsCount: '5',
      avgAgencyCheck: '2560000.00',
      taxRate: '3',
      reason: '',
    });
    expect(values.effectiveFrom).not.toBe('2020-01-01');
  });
});
