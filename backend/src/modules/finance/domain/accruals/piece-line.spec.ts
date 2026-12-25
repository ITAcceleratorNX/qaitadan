import { inKzt } from './accrual-line';
import { pieceLines, type PieceInput, type PieceTerm } from './piece-line';

const amounts = (input: PieceInput) =>
  pieceLines(input).map(({ line }) => line.amount);
const only = (input: PieceInput) => pieceLines(input)[0]?.line;

// ТЗ финансов §4: [1, 45) — 3 500, [45, 60] — 5 500, (60, ∞) — 7 500
const MIDDLE_TIER = {
  fromVolume: '45',
  toVolume: '60',
  fromInclusive: true,
  toInclusive: true,
  rate: '5500.00',
};
const DURATION_TIERS = [
  {
    fromVolume: '1',
    toVolume: '45',
    fromInclusive: true,
    toInclusive: false,
    rate: '3500.00',
  },
  MIDDLE_TIER,
  {
    fromVolume: '60',
    toVolume: null,
    fromInclusive: false,
    toInclusive: false,
    rate: '7500.00',
  },
];
const term: PieceTerm = {
  id: 't1',
  scheme: 'PER_UNIT',
  currency: 'KZT',
  unitRate: null,
  workUnitId: 'video',
  tierBasis: 'ITEM_DURATION',
  tiers: DURATION_TIERS,
};
function videos(...durations: (number | null)[]): PieceInput {
  return {
    acceptance: {
      id: 'acc1',
      acceptedOn: '2027-02-17',
      workUnitId: 'video',
      volume: String(durations.length),
      items: durations.map((durationSeconds, index) => ({
        position: index + 1,
        durationSeconds,
      })),
    },
    term,
  };
}

describe('Сдельная строка за приёмку', () => {
  it('ТЗ §4: ролики 30, 50 и 75 сек. — строка на каждый: 3 500, 5 500 и 7 500', () => {
    const lines = pieceLines(videos(30, 50, 75));
    expect(lines.map(({ line }) => line.amount)).toEqual([
      '3500.00',
      '5500.00',
      '7500.00',
    ]);
    expect(lines[1]).toMatchObject({
      unitNo: 2,
      line: {
        kind: 'PER_UNIT',
        status: 'DRAFT',
        quantity: '1',
        unitRate: '5500.00',
        factor: null,
        idempotencyKey: 'acceptance:acc1:PER_UNIT:2',
        accrualMonth: '2027-02-01',
        breakdown: { position: 2, durationSeconds: 50 },
      },
    });
  });

  it('граница 45 и 60 сек. — по условиям, а не в коде', () => {
    expect(amounts(videos(44, 45, 60, 61))).toEqual([
      '3500.00',
      '5500.00',
      '5500.00',
      '7500.00',
    ]);
  });

  it('ролик без тарифа ждёт уточнения один, остальные посчитаны (ТЗ 3.2 §5)', () => {
    const lines = pieceLines(videos(44, null, 60, 61));
    expect(lines.map(({ line }) => [line.amount, line.blockerCode])).toEqual([
      ['3500.00', null],
      [null, 'DURATION_MISSING'],
      ['5500.00', null],
      ['7500.00', null],
    ]);
  });

  it.each<[string, PieceInput, string]>([
    ['длительность вне диапазонов', videos(0), 'TIER_MISSING'],
    [
      'диапазоны пересекаются',
      {
        ...videos(50),
        term: {
          ...term,
          tiers: [...DURATION_TIERS, { ...MIDDLE_TIER, rate: '1.00' }],
        },
      },
      'RATE_CONFLICT',
    ],
    ['нет роликов', videos(), 'DURATION_MISSING'],
    ['нет условий', { ...videos(30), term: null }, 'RATE_NOT_AGREED'],
    [
      'условия не выбраны из нескольких',
      { ...videos(30), term: null, missing: 'TERM_AMBIGUOUS' },
      'TERM_AMBIGUOUS',
    ],
    [
      'за ту же работу есть ставка за проект',
      { ...videos(30), conflict: true },
      'RATE_CONFLICT',
    ],
    [
      'единица приёмки не совпадает с тарифом',
      { ...videos(30), term: { ...term, workUnitId: 'post' } },
      'UNIT_MISMATCH',
    ],
  ])('%s — «Требует уточнения» без суммы', (_name, input, blocker) => {
    const line = only(input);
    expect(line).toMatchObject({
      status: 'NEEDS_REVIEW',
      amount: null,
      blockerCode: blocker,
    });
    expect(line?.breakdown.blockers).toContain(blocker);
  });

  it('по объёму: принятый объём × ставка, округление до копеек в конце', () => {
    const input = {
      acceptance: { ...videos().acceptance, volume: '2.505' },
      term: {
        ...term,
        tierBasis: 'VOLUME' as const,
        unitRate: '1000.10',
        tiers: [],
      },
    };
    expect(only(input)).toMatchObject({
      status: 'DRAFT',
      amount: '2505.25',
      quantity: '2.505',
      unitRate: '1000.10',
    });
  });

  it('по объёму без ставки — диапазон по объёму; без ставки и диапазонов — не согласовано', () => {
    const acceptance = { ...videos().acceptance, volume: '50' };
    const volumeTerm = { ...term, tierBasis: 'VOLUME' as const };
    expect(only({ acceptance, term: volumeTerm })).toMatchObject({
      amount: '275000.00',
      unitRate: '5500.00',
    });
    expect(
      only({ acceptance, term: { ...volumeTerm, tiers: [] } }),
    ).toMatchObject({ blockerCode: 'RATE_NOT_AGREED' });
  });

  it('условия не сдельные — строки за приёмку нет', () => {
    expect(
      pieceLines({ ...videos(30), term: { ...term, scheme: 'FIXED' } }),
    ).toEqual([]);
  });
});

describe('Сумма в тенге', () => {
  const usd = only({
    ...videos(30),
    term: {
      ...term,
      currency: 'USD',
      tiers: [{ ...MIDDLE_TIER, fromVolume: '1', rate: '10.00' }],
    },
  });

  it('валютная строка пересчитывается по курсу на дату приёмки', () => {
    if (!usd) throw new Error('No line');
    expect(
      inKzt(usd, { rate: '500.123456', date: '2027-02-17' }),
    ).toMatchObject({
      amountKzt: '5001.23',
      fxRate: '500.123456',
      fxRateDate: '2027-02-17',
      line: { status: 'DRAFT', amount: '10.00' },
    });
  });

  it('без курса — «Требует уточнения», сумма в валюте остаётся в разбивке', () => {
    if (!usd) throw new Error('No line');
    expect(inKzt(usd, null)).toMatchObject({
      amountKzt: null,
      fxRate: null,
      line: {
        status: 'NEEDS_REVIEW',
        amount: null,
        blockerCode: 'FX_RATE_MISSING',
        breakdown: { amountInCurrency: '10.00', blockers: ['FX_RATE_MISSING'] },
      },
    });
  });
});
