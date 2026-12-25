import { MoneyDecimal } from '../../../../platform/money/money';
import type { PayrollTerm } from '../payroll-components';
import { INITIAL_PAYROLL_RULES } from '../payroll-rules';
import {
  payrollMonth,
  type AcceptedWork,
  type MonthCalendar,
  type ParticipationInput,
  type PayrollLine,
  type PayrollMonthInput,
  type PlannedVolume,
  type SalarySource,
  type SegmentInput,
} from '.';

// Февраль 2027: 1-е — понедельник, 20 рабочих дней, с 15-го — 10
const FEBRUARY = '2027-02-01';
const CALENDAR: MonthCalendar = {
  exceptions: [],
  confirmedMonths: new Set([FEBRUARY, '2027-03-01', '2027-04-01']),
};
const UNCONFIRMED: MonthCalendar = {
  exceptions: [],
  confirmedMonths: new Set(),
};

const term = (fields: Partial<PayrollTerm> = {}): PayrollTerm => ({
  id: 'rate',
  scheme: 'PER_PROJECT',
  currency: 'KZT',
  fixedAmount: null,
  perProjectAmount: '70000.00',
  unitRate: null,
  workUnitId: null,
  tierBasis: 'VOLUME',
  tiers: [],
  rateBasis: 'MONTH',
  payPercentSource: 'NOT_APPLIED',
  overLimitRule: null,
  commissionPercent: null,
  commissionBase: null,
  commissionEvent: null,
  commissionOnProlongation: null,
  ...fields,
});
const segment = (fields: Partial<SegmentInput> = {}): SegmentInput => ({
  validFrom: '2027-02-01',
  from: '2027-02-01',
  to: '2027-02-28',
  term: term(),
  missing: null,
  candidates: [],
  ...fields,
});
const reels = (fields: Partial<PlannedVolume> = {}): PlannedVolume => ({
  scopeItemId: 'reels',
  itemName: 'Монтаж роликов',
  workUnitId: 'video',
  contractPlan: '20',
  personalPlan: '12',
  accepted: '9',
  ...fields,
});
const part = (
  fields: Partial<ParticipationInput> = {},
): ParticipationInput => ({
  assignmentId: 'a1',
  employeeId: 'e1',
  projectId: 'p1',
  period: { id: 'period-1', from: '2027-02-01', to: '2027-02-28' },
  periodRules: INITIAL_PAYROLL_RULES,
  monthRules: INITIAL_PAYROLL_RULES,
  percentChoice: null,
  scope: [],
  accepted: [],
  segments: [segment()],
  ...fields,
});
const salary = (fields: Partial<SalarySource> = {}): SalarySource => ({
  employeeId: 'e1',
  isActive: true,
  terms: [
    {
      id: 'salary',
      currency: 'KZT',
      fixedAmount: '300000.00',
      validFrom: '2026-01-01',
      validTo: null,
    },
  ],
  rules: INITIAL_PAYROLL_RULES,
  entered: null,
  ...fields,
});
const calculate = (fields: Partial<PayrollMonthInput> = {}) =>
  payrollMonth({
    month: FEBRUARY,
    calendar: CALENDAR,
    participations: [],
    pieces: [],
    salaries: [],
    commissions: [],
    adjustments: [],
    carried: new Map(),
    ...fields,
  });
const total = (lines: readonly PayrollLine[]) =>
  lines
    .reduce((sum, line) => sum.plus(line.amount ?? 0), new MoneyDecimal(0))
    .toFixed(2);
const only = (fields: Partial<PayrollMonthInput>) => {
  const lines = calculate(fields);
  expect(lines).toHaveLength(1);
  return lines[0];
};

describe('ТЗ 3.2 §3: из чего складывается начисление', () => {
  it('оклад 300 000 и две ставки 70 000 и 50 000 — 420 000, оклад один', () => {
    const lines = calculate({
      salaries: [salary()],
      participations: [
        part(),
        part({
          assignmentId: 'a2',
          projectId: 'p2',
          segments: [segment({ term: term({ perProjectAmount: '50000.00' }) })],
        }),
      ],
    });
    expect(total(lines)).toBe('420000.00');
    expect(lines.map(({ key }) => key)).toEqual([
      'salary:e1:2027-02',
      'project:a1:period-1:2027-02-01:2027-02',
      'project:a2:period-1:2027-02-01:2027-02',
    ]);
    expect(total(lines.filter(({ projectId }) => projectId === 'p1'))).toBe(
      '70000.00',
    );
  });

  it('роль без отдельной оплаты оклад не меняет и видна как «Не применяется»', () => {
    const lines = calculate({
      salaries: [salary()],
      participations: [
        part({
          segments: [
            segment({
              term: term({ scheme: 'FIXED', fixedAmount: '300000.00' }),
            }),
          ],
        }),
      ],
    });
    expect(total(lines)).toBe('300000.00');
    expect(lines[1]).toMatchObject({
      state: 'NOT_APPLICABLE',
      amount: null,
      gaps: [],
      entry: null,
    });
  });

  it.each([
    [null, 'RATE_NOT_AGREED'],
    ['TERM_AMBIGUOUS', 'TERM_AMBIGUOUS'],
  ] as const)(
    'условий нет (%s) — причина, а не ноль; оклад посчитан',
    (missing, gap) => {
      const lines = calculate({
        salaries: [salary()],
        participations: [
          part({
            segments: [
              segment({ term: null, missing, candidates: ['t1', 't2'] }),
            ],
          }),
        ],
      });
      expect(total(lines)).toBe('300000.00');
      expect(lines[1]).toMatchObject({
        state: 'NEEDS_CLARIFICATION',
        amount: null,
        gaps: [gap],
        details: { candidates: ['t1', 't2'] },
      });
    },
  );

  it('согласованный ноль — рассчитанная сумма', () => {
    expect(
      only({
        participations: [
          part({
            segments: [segment({ term: term({ perProjectAmount: '0.00' }) })],
          }),
        ],
      }),
    ).toMatchObject({ state: 'CALCULATED', amount: '0.00' });
  });

  it('две ставки за одну работу — обе части ждут решения', () => {
    const lines = calculate({
      participations: [
        part({ scope: [reels()] }),
        part({
          assignmentId: 'a2',
          scope: [reels()],
          segments: [segment({ term: PIECE })],
        }),
      ],
      pieces: [
        piece('w1', { items: [{ position: 1, durationSeconds: 44 }] }, 'a2'),
      ],
    });
    expect(lines.map(({ kind, gaps }) => [kind, gaps])).toEqual([
      ['PROJECT_RATE', ['RATE_CONFLICT']],
      ['PER_UNIT', ['RATE_CONFLICT']],
    ]);
  });
});

describe('ТЗ 3.2 §4: периоды и процент', () => {
  it('ставка за месяц: 10 рабочих дней из 20 — 35 000 из 70 000', () => {
    expect(
      only({
        participations: [
          part({
            segments: [
              segment({ validFrom: '2027-02-15', from: '2027-02-15' }),
            ],
          }),
        ],
      }),
    ).toMatchObject({
      amount: '35000.00',
      entry: {
        line: { factor: '0.5000000000', workingDays: 10, monthWorkingDays: 20 },
      },
    });
  });

  it('полному месяцу календарь не нужен, неполный без него ждёт подтверждения', () => {
    expect(
      only({ calendar: UNCONFIRMED, participations: [part()] })?.amount,
    ).toBe('70000.00');
    expect(
      only({
        calendar: UNCONFIRMED,
        participations: [part({ segments: [segment({ from: '2027-02-15' })] })],
      })?.gaps,
    ).toEqual(['CALENDAR_NOT_CONFIRMED']);
  });

  it('план первого неполного месяца — 10 из 20: время не уменьшает сумму дважды', () => {
    const line = only({
      participations: [
        part({
          period: { id: 'period-1', from: '2027-02-15', to: '2027-03-12' },
          scope: [reels({ personalPlan: '20', accepted: '12' })],
          accepted: [
            work('w1', { volume: '10' }),
            work('w2', { volume: '2', acceptedOn: '2027-03-02' }),
          ],
          segments: [
            segment({
              from: '2027-02-15',
              to: '2027-03-12',
              term: term({ payPercentSource: 'PLAN_COMPLETION' }),
            }),
          ],
        }),
      ],
    });
    expect(line).toMatchObject({
      amount: '35000.00',
      details: {
        percent: { measured: '100' },
        volumes: [
          { personalPlan: '20', monthPlan: '10', acceptedInMonth: '10' },
        ],
      },
    });
  });

  it('сумма 90 000 за период в 15 дней: 9 и 6 дней дают 54 000 и 36 000', () => {
    // 16.02–08.03: 9 рабочих дней в феврале и 6 в марте
    const participations = [
      part({
        period: { id: 'period-1', from: '2027-02-16', to: '2027-03-08' },
        segments: [
          segment({
            from: '2027-02-16',
            to: '2027-03-08',
            term: term({
              rateBasis: 'CONTRACT_PERIOD',
              perProjectAmount: '90000.00',
            }),
          }),
        ],
      }),
    ];
    expect(only({ participations })?.amount).toBe('54000.00');
    expect(only({ month: '2027-03-01', participations })?.amount).toBe(
      '36000.00',
    );
    expect(calculate({ month: '2027-04-01', participations })).toEqual([]);
  });

  it('копейки округления — в последней части: месяцы дают ровно сумму', () => {
    // 01.02–30.04: 20, 23 и 22 рабочих дня
    const participations = [
      part({
        period: { id: 'period-1', from: '2027-02-01', to: '2027-04-30' },
        segments: [
          segment({
            to: '2027-04-30',
            term: term({
              rateBasis: 'CONTRACT_PERIOD',
              perProjectAmount: '100000.00',
            }),
          }),
        ],
      }),
    ];
    const amounts = [FEBRUARY, '2027-03-01', '2027-04-01'].map(
      (month) => only({ month, participations })?.amount,
    );
    expect(amounts).toEqual(['30769.23', '35384.62', '33846.15']);
    expect(
      amounts
        .reduce((sum, amount) => sum.plus(amount ?? 0), new MoneyDecimal(0))
        .toFixed(2),
    ).toBe('100000.00');
  });

  it('период без рабочих дней: делить не на что', () => {
    expect(
      only({
        participations: [
          part({
            period: { id: 'period-1', from: '2027-02-06', to: '2027-02-07' },
            segments: [
              segment({
                from: '2027-02-06',
                to: '2027-02-06',
                term: term({ rateBasis: 'CONTRACT_PERIOD' }),
              }),
            ],
          }),
        ],
      })?.gaps,
    ).toEqual(['NO_WORKING_DAYS']);
  });

  it('смена ставки внутри месяца: каждая — за свои дни', () => {
    const lines = calculate({
      participations: [
        part({
          segments: [
            segment({ to: '2027-02-14' }),
            segment({
              validFrom: '2027-02-15',
              from: '2027-02-15',
              term: term({ id: 'new', perProjectAmount: '90000.00' }),
            }),
          ],
        }),
      ],
    });
    expect(
      lines.map(({ amount, paymentTermId }) => [amount, paymentTermId]),
    ).toEqual([
      ['35000.00', 'rate'],
      ['45000.00', 'new'],
    ]);
  });

  const editor = (
    fields: Partial<ParticipationInput>,
    rule: Partial<PayrollTerm> = {},
  ) =>
    part({
      scope: [reels()],
      segments: [
        segment({
          term: term({
            perProjectAmount: '80000.00',
            payPercentSource: 'PLAN_COMPLETION',
            ...rule,
          }),
        }),
      ],
      ...fields,
    });

  it('два монтажёра: 9 из 12 и 8 из 8 при 80 000 — 60 000 и 80 000, вместе 140 000', () => {
    const lines = calculate({
      participations: [
        editor({}),
        editor({
          assignmentId: 'a2',
          employeeId: 'e2',
          scope: [reels({ personalPlan: '8', accepted: '8' })],
        }),
      ],
    });
    expect(lines.map(({ amount }) => amount)).toEqual(['60000.00', '80000.00']);
    expect(total(lines)).toBe('140000.00');
  });

  it('приняли десятый ролик — 66 666,67', () => {
    expect(
      only({ participations: [editor({ scope: [reels({ accepted: '10' })] })] })
        ?.amount,
    ).toBe('66666.67');
  });

  it.each([
    [null, null, ['OVER_LIMIT_RULE_NOT_SET']],
    ['CAP_AT_100', '80000.00', []],
    ['ACTUAL', '100000.00', []],
  ] as const)(
    'загрузка 125 %%, правило %s — сумма %s, исходный процент сохранён',
    (overLimitRule, amount, gaps) => {
      expect(
        only({
          participations: [
            editor({ scope: [reels({ accepted: '15' })] }, { overLimitRule }),
          ],
        }),
      ).toMatchObject({
        amount,
        gaps,
        details: { percent: { measured: '125' } },
      });
    },
  );

  it('ручные 0 % — нулевая часть, пустой процент — пропуск', () => {
    const manual = (percent: string | null) =>
      only({
        participations: [
          editor({
            percentChoice: {
              id: 'choice',
              versionNo: 1,
              source: 'MANUAL',
              percent,
              reason: 'По акту',
            },
          }),
        ],
      });
    expect(manual('0')).toMatchObject({ state: 'CALCULATED', amount: '0.00' });
    expect(manual(null)).toMatchObject({
      amount: null,
      gaps: ['PAY_PERCENT_NOT_SET'],
    });
  });
});

const PIECE = term({
  id: 'piece',
  scheme: 'PER_UNIT',
  perProjectAmount: null,
  rateBasis: null,
  payPercentSource: null,
  workUnitId: 'video',
  tierBasis: 'ITEM_DURATION',
  tiers: [
    ['1', '44', '3500.00'],
    ['45', '60', '5500.00'],
    ['61', null, '7500.00'],
  ].map(([fromVolume, toVolume, rate]) => ({
    fromVolume: fromVolume ?? '',
    toVolume: toVolume ?? null,
    fromInclusive: true,
    toInclusive: true,
    rate: rate ?? '',
  })),
});
function work(id: string, fields: Partial<AcceptedWork> = {}): AcceptedWork {
  return {
    id,
    assignmentId: 'a1',
    periodId: 'period-1',
    scopeItemId: 'reels',
    acceptedOn: '2027-02-17',
    workUnitId: 'video',
    volume: '1',
    items: [],
    ...fields,
  };
}
const piece = (
  id: string,
  fields: Partial<AcceptedWork>,
  assignmentId = 'a1',
  own: PayrollTerm = PIECE,
) => ({
  employeeId: 'e1',
  projectId: 'p1',
  work: work(id, { ...fields, assignmentId }),
  term: own,
  missing: null,
});

describe('ТЗ 3.2 §5: сдельная работа, оклад и комиссия', () => {
  const items = [44, 45, 60, 61].map((durationSeconds, index) => ({
    position: index + 1,
    durationSeconds,
  }));

  it('44, 45, 60 и 61 секунда — 22 000; календарь не нужен', () => {
    const lines = calculate({
      calendar: UNCONFIRMED,
      pieces: [piece('w1', { volume: '4', items })],
    });
    expect(total(lines)).toBe('22000.00');
  });

  it('45 секунд без тарифа: три ролика дают 16 500, четвёртый ждёт', () => {
    const gapTerm = {
      ...PIECE,
      tiers: PIECE.tiers.map((tier) =>
        tier.fromVolume === '45' ? { ...tier, fromInclusive: false } : tier,
      ),
    };
    const lines = calculate({
      pieces: [piece('w1', { volume: '4', items }, 'a1', gapTerm)],
    });
    expect(total(lines)).toBe('16500.00');
    expect(lines.filter(({ amount }) => amount === null)).toMatchObject([
      { unitNo: 2, gaps: ['TIER_MISSING'] },
    ]);
  });

  it('новая версия условий с тем же окладом месяц не делит', () => {
    const [first] = salary().terms;
    if (!first) throw new Error('No term');
    expect(
      only({
        calendar: UNCONFIRMED,
        salaries: [
          salary({
            terms: [
              { ...first, validTo: '2027-02-10' },
              { ...first, id: 'next', validFrom: '2027-02-11' },
            ],
          }),
        ],
      })?.amount,
    ).toBe('300000.00');
  });

  it.each([
    ['приём 15-го', [{ validFrom: '2027-02-15' }], '150000.00'],
    ['уход 12-го', [{ validTo: '2027-02-12' }], '150000.00'],
    [
      'смена оклада с 15-го',
      [
        { validTo: '2027-02-14' },
        { id: 'next', validFrom: '2027-02-15', fixedAmount: '400000.00' },
      ],
      '350000.00',
    ],
  ])('%s: оклад по рабочим дням — %s', (_name, terms, amount) => {
    const [base] = salary().terms;
    if (!base) throw new Error('No term');
    const source = salary({ terms: terms.map((own) => ({ ...base, ...own })) });
    expect(only({ salaries: [source] })?.amount).toBe(amount);
  });

  it('правило «вносит финансист»: до суммы — причина, потом его сумма', () => {
    const [base] = salary().terms;
    if (!base) throw new Error('No term');
    const source = salary({
      terms: [{ ...base, validFrom: '2027-02-15' }],
      rules: { ...INITIAL_PAYROLL_RULES, salaryHireMonth: 'MANUAL' },
    });
    expect(only({ salaries: [source] })?.gaps).toEqual([
      'SALARY_PARTIAL_MONTH',
    ]);
    expect(
      only({
        salaries: [{ ...source, entered: { id: 'm1', amount: '120000.00' } }],
      })?.amount,
    ).toBe('120000.00');
  });

  it('сотрудник в архиве с бессрочным окладом: конец срока нужно указать', () => {
    expect(only({ salaries: [salary({ isActive: false })] })?.gaps).toEqual([
      'SALARY_END_NOT_SET',
    ]);
  });

  const commission = {
    employeeId: 'manager',
    projectId: 'p1',
    period: { id: 'period-1', from: '2027-02-01', to: '2027-04-30' },
    isProlongation: false,
    terms: [
      term({
        id: 'commission',
        scheme: 'COMMISSION',
        perProjectAmount: null,
        rateBasis: null,
        payPercentSource: null,
        commissionPercent: '5',
        commissionBase: 'CONFIRMED_AMOUNT',
        commissionEvent: 'CLIENT_PAID',
      }),
    ],
    signedOn: '2027-01-20',
    launchedOn: '2027-02-01',
    contractAmount: '900000.00',
    confirmation: null,
  };
  const paid = (clientPaidOn: string, baseAmount: string | null) => ({
    ...commission,
    confirmation: { id: 'fact', clientPaidOn, baseAmount },
  });

  it('до события — «Ожидает события», после — 400 000 × 5 % один раз', () => {
    expect(only({ commissions: [commission] })).toMatchObject({
      state: 'AWAITING_EVENT',
      amount: null,
      entry: null,
    });
    const source = paid('2027-03-10', '400000.00');
    expect(only({ commissions: [source] })?.state).toBe('AWAITING_EVENT');
    expect(only({ month: '2027-03-01', commissions: [source] })).toMatchObject({
      state: 'CALCULATED',
      amount: '20000.00',
    });
    expect(calculate({ month: '2027-04-01', commissions: [source] })).toEqual(
      [],
    );
  });

  it('база не подтверждена — чек договора вместо неё не берётся', () => {
    expect(only({ commissions: [paid('2027-02-10', null)] })).toMatchObject({
      amount: null,
      gaps: ['COMMISSION_BASE_NOT_CONFIRMED'],
      details: { contractAmount: '900000.00' },
    });
  });

  it('правило не выбрано — причина в расчёте, начисления нет', () => {
    const [own] = commission.terms;
    if (!own) throw new Error('No term');
    expect(
      only({
        commissions: [
          {
            ...commission,
            terms: [{ ...own, commissionBase: null, commissionEvent: null }],
          },
        ],
      }),
    ).toMatchObject({
      state: 'NEEDS_CLARIFICATION',
      gaps: ['COMMISSION_BASE_NOT_SET', 'COMMISSION_EVENT_NOT_SET'],
      entry: null,
    });
  });

  it.each([
    [false, 0],
    [null, 1],
    [true, 1],
  ])(
    'продление при правиле «%s»: строк — %d',
    (commissionOnProlongation, count) => {
      const [own] = commission.terms;
      if (!own) throw new Error('No term');
      expect(
        calculate({
          commissions: [
            {
              ...commission,
              isProlongation: true,
              terms: [{ ...own, commissionOnProlongation }],
            },
          ],
        }),
      ).toHaveLength(count);
    },
  );

  it('подряд 45 000 и поправка −5 000 — 40 000; снятая основа оставляет поправку без суммы', () => {
    const adjustment = {
      accrualId: 'adj',
      employeeId: 'e1',
      projectId: 'p1',
      projectPeriodId: 'period-1',
      assignmentId: 'a1',
      paymentTermId: 'rate',
      amount: '-5000.00',
      reason: 'Недоделка',
      isApproved: false,
      corrects: null,
      source: {
        id: 'line',
        key: 'project:a1:period-1:2027-02-01:2027-02',
        kind: 'PROJECT_RATE' as const,
        status: 'DRAFT' as const,
        month: FEBRUARY,
      },
    };
    const participations = [
      part({
        segments: [segment({ term: term({ perProjectAmount: '45000.00' }) })],
      }),
    ];
    expect(
      total(calculate({ participations, adjustments: [adjustment] })),
    ).toBe('40000.00');
    // Участия больше нет: строку снимет этот же расчёт, хотя в реестре она ещё черновик
    expect(only({ adjustments: [adjustment] })).toMatchObject({
      amount: null,
      gaps: ['ADJUSTMENT_SOURCE_LOST'],
    });
    // Премию вносит человек: пока её не сняли, поправка к ней действует
    const bonus = { ...adjustment.source, kind: 'BONUS' as const };
    expect(
      only({ adjustments: [{ ...adjustment, source: bonus }] }),
    ).toMatchObject({ amount: '-5000.00' });
  });
});
