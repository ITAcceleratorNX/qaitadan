import { termFixture } from '../../test/paymentTerm';
import { emptyTier } from '../rates/tiers';
import {
  termBody,
  termSchemaFor,
  termValues,
  versionSchemaFor,
  versionValues,
  type TermForm,
} from './schema';

const UNIT = { id: 'unit-sec', name: 'Секунда', quantityPrecision: 0 };
const schema = termSchemaFor([UNIT]);
const form = (overrides: Partial<TermForm>): TermForm => ({
  ...termValues(),
  reason: 'Согласовано',
  ...overrides,
});
const errors = (values: TermForm) => {
  const result = schema.safeParse(values);
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map(({ path, message }) => [
          path.join('.'),
          message,
        ]),
      );
};

describe('условия оплаты: проверки формы', () => {
  it('оклад обязателен, отрицательная сумма не проходит', () => {
    expect(errors(form({ fixedAmount: '' }))).toHaveProperty('fixedAmount');
    expect(errors(form({ fixedAmount: '-1' }))).toHaveProperty('fixedAmount');
    expect(errors(form({ fixedAmount: '0' }))).toEqual({});
  });

  it('плановое число проектов — целое больше нуля, но необязательное', () => {
    expect(
      errors(form({ fixedAmount: '1', plannedProjectsPerPerson: '2.5' })),
    ).toHaveProperty('plannedProjectsPerPerson');
    expect(
      errors(form({ fixedAmount: '1', plannedProjectsPerPerson: '0' })),
    ).toHaveProperty('plannedProjectsPerPerson');
    expect(errors(form({ fixedAmount: '1' }))).toEqual({});
  });

  it('ручная ставка — без суммы, но с комментарием', () => {
    expect(errors(form({ scheme: 'MANUAL' }))).toHaveProperty('comment');
    expect(errors(form({ scheme: 'MANUAL', comment: 'По проекту' }))).toEqual(
      {},
    );
  });

  it('интервалы не пересекаются и соблюдают точность единицы', () => {
    const first = {
      ...emptyTier('0'),
      toVolume: '45',
      toInclusive: true,
      rate: '100',
    };
    const second = { ...emptyTier('45'), rate: '200' };
    const tiers = [first, second];
    const values = form({
      scheme: 'PER_UNIT',
      unitMode: 'TIERS',
      workUnitId: UNIT.id,
      tiers,
    });
    expect(errors(values)).toHaveProperty('tiers.1.fromVolume');
    expect(
      errors({
        ...values,
        tiers: [{ ...first, toInclusive: false }, second],
      }),
    ).toEqual({});
    expect(
      errors({ ...values, tiers: [{ ...emptyTier('0.5'), rate: '1' }] }),
    ).toHaveProperty('tiers.0.fromVolume');
  });
});

describe('условия оплаты: тело запроса', () => {
  it('поля чужой схемы уходят как null', () => {
    const body = termBody(
      form({
        scheme: 'PER_PROJECT',
        fixedAmount: '100',
        perProjectAmount: '50 000',
        plannedProjectsPerPerson: '3',
      }),
      'KZT',
    );
    expect(body).toMatchObject({
      scheme: 'PER_PROJECT',
      fixedAmount: null,
      perProjectAmount: '50000',
      plannedProjectsPerPerson: null,
      unitRate: null,
      workUnitId: null,
      currency: 'KZT',
    });
    expect(body).not.toHaveProperty('tiers');
  });

  it('сдельная по интервалам: без одиночной ставки, без «до» не включительно', () => {
    const body = termBody(
      form({
        scheme: 'PER_UNIT',
        unitMode: 'TIERS',
        unitRate: '5',
        workUnitId: UNIT.id,
        tiers: [{ ...emptyTier('0'), toInclusive: true, rate: '100' }],
      }),
      'KZT',
    );
    expect(body.unitRate).toBeNull();
    expect(body.tiers).toEqual([
      {
        fromVolume: '0',
        toVolume: null,
        fromInclusive: true,
        toInclusive: false,
        rate: '100',
      },
    ]);
  });

  it('новая версия начинается позже текущей, исправление дату не спрашивает', () => {
    const term = termFixture({ validFrom: '2026-12-01' });
    const values = { ...versionValues(term, 'version'), reason: 'Индексация' };
    const version = versionSchemaFor(term, 'version', []);
    expect(
      version.safeParse({ ...values, validFrom: '2026-12-01' }).success,
    ).toBe(false);
    expect(
      version.safeParse({ ...values, validFrom: '2026-12-02' }).success,
    ).toBe(true);
    const correct = versionSchemaFor(term, 'correct', []);
    expect(
      correct.safeParse({
        ...versionValues(term, 'correct'),
        reason: 'Опечатка',
      }).success,
    ).toBe(true);
  });
});
