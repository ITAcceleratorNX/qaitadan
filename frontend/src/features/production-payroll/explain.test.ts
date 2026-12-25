import { lineOf } from '../../test/productionPayroll';
import type { EnumName } from '../references/ReferencesContext';
import { changeText, divergenceText, explainLine, lineTitle } from './explain';

const LABELS: Partial<Record<string, string>> = {
  'paymentRateBasis.CONTRACT_PERIOD': 'За договорный период',
  'payPercentSource.PLAN_COMPLETION': 'Выполнение личного плана',
  'overLimitRule.CAP_AT_100': 'Не больше полной ставки',
  'commissionBase.CONFIRMED_AMOUNT': 'Сумма, подтверждённая финансистом',
  'commissionEvent.CLIENT_PAID': 'Клиент оплатил',
  'accrualKind.PER_UNIT': 'За принятые единицы',
  'payrollLineState.NEEDS_CLARIFICATION': 'Требует уточнения',
  'accrualBlocker.PAY_PERCENT_NOT_SET': 'Не введён процент для оплаты',
};
const label = (name: EnumName, code: string) =>
  LABELS[`${name}.${code}`] ?? code;
/** Intl ставит неразрывные пробелы: для сравнения они обычные. */
const plain = (text: string | null) => (text ?? '').replace(/\s/g, ' ');
const explain = (...args: Parameters<typeof lineOf>) =>
  plain(explainLine(lineOf(...args), label).join(' '));

const plan = (accepted: string) => [
  {
    itemName: 'Ролики',
    plan: '12.000',
    accepted,
    monthPlan: null,
    acceptedInMonth: null,
  },
];
const percent = (measured: string, payable: string | null) => ({
  source: 'PLAN_COMPLETION' as const,
  measured,
  payable,
  overLimitRule: 'CAP_AT_100' as const,
  choiceReason: null,
});

describe('объяснение суммы', () => {
  it('пример из ТЗ: тариф, условие, объём, процент, результат и изменение', () => {
    expect(
      explain({
        amount: '66666.67',
        previous: { versionNo: 1, state: 'CALCULATED', amount: '60000.00' },
        change: '6666.67',
        basis: { percent: percent('83.3333', '83.3333'), volumes: plan('10') },
      }),
    ).toBe(
      'Ставка 80 000 ₸ за договорный период. Условие — выполнение личного плана. ' +
        'Ролики: по плану 12, принято 10. Выполнение — 83,3333 %. ' +
        'Начислено 66 666,67 ₸. Было 60 000 ₸ (версия 1), изменение +6 666,67 ₸.',
    );
  });

  it('выше 100 %: виден и факт, и сколько оплачивается', () => {
    const text = explain({
      basis: { percent: percent('125', '100'), volumes: plan('15') },
    });
    expect(text).toContain('Выполнение — 125 %.');
    expect(text).toContain('К оплате 100 %: не больше полной ставки.');
  });

  it('часть периода: рабочие дни месяца из дней всего периода', () => {
    expect(
      explain({
        basis: {
          part: { from: '2026-12-16', to: '2026-12-31' },
          workingDays: 10,
          wholeDays: 20,
        },
      }),
    ).toContain('За 16.12.2026 — 31.12.2026: 10 из 20 рабочих дней.');
  });

  it('сдельная работа: номер ролика в названии, тариф без «1 ×»', () => {
    const line = {
      kind: 'PER_UNIT' as const,
      amount: '7000.00',
      task: { id: 'task-1', title: 'Смонтировать Reels' },
      basis: {
        rate: '7000.00',
        quantity: '1',
        acceptedOn: '2026-12-10',
        unitNo: 2,
        durationSeconds: 45,
      },
    };
    expect(lineTitle(lineOf(line), label)).toBe(
      'Смонтировать Reels, ролик № 2',
    );
    expect(explain(line)).toBe(
      'Работа принята 10.12.2026. Длительность 45 с. Тариф 7 000 ₸. Начислено 7 000 ₸.',
    );
  });

  it('оклад: целый месяц — одной фразой, две ставки — по частям', () => {
    const part = {
      paymentTermId: 'term-1',
      from: '2026-12-01',
      to: '2026-12-15',
      fixedAmount: '300000.00',
      workingDays: 11,
      wholeDays: 22,
    };
    const salary = { kind: 'SALARY' as const, amount: '300000.00' };
    expect(
      explain({
        ...salary,
        basis: {
          rate: '300000.00',
          salaryParts: [{ ...part, workingDays: 22 }],
        },
      }),
    ).toBe('Оклад 300 000 ₸ за месяц. Начислено 300 000 ₸.');
    expect(explain({ ...salary, basis: { salaryParts: [part] } })).toContain(
      'За 01.12.2026 — 15.12.2026: оклад 300 000 ₸, 11 из 22 рабочих дней.',
    );
  });

  it('комиссия до события: сумма договора — только подсказка', () => {
    expect(
      explain({
        kind: 'COMMISSION',
        state: 'AWAITING_EVENT',
        amount: null,
        basis: {
          commission: {
            base: 'CONFIRMED_AMOUNT',
            baseAmount: null,
            percent: '5',
            event: 'CLIENT_PAID',
            eventOn: null,
            contractAmount: '400000.00',
            isProlongation: false,
          },
        },
      }),
    ).toBe(
      '5 % от базы (сумма, подтверждённая финансистом). Событие — клиент оплатил: ещё не наступило. ' +
        'Сумма договора — 400 000 ₸: подсказка, а не база комиссии.',
    );
  });

  it('раньше суммы не было: вместо разницы — прежнее состояние', () => {
    const line = lineOf({
      previous: { versionNo: 3, state: 'NEEDS_CLARIFICATION', amount: null },
    });
    expect(plain(changeText(line, label))).toBe(
      'Раньше — «Требует уточнения» (версия 3).',
    );
  });

  it('расхождение с утверждённой суммой объяснено по каждой причине', () => {
    const diverging = (
      reason: 'AMOUNT_CHANGED' | 'NO_BASIS' | 'MONTH_LOCKED',
      calculatedAmount: string | null,
      gaps: 'PAY_PERCENT_NOT_SET'[] = [],
    ) =>
      plain(
        divergenceText(
          lineOf({
            amount: '60000.00',
            diverges: true,
            calculatedAmount,
            divergence: { reason, gaps },
          }),
          label,
        ),
      );
    expect(diverging('AMOUNT_CHANGED', '66666.67')).toBe(
      'Утверждено 60 000 ₸, новый расчёт — 66 666,67 ₸.',
    );
    expect(diverging('AMOUNT_CHANGED', null, ['PAY_PERCENT_NOT_SET'])).toBe(
      'Утверждено 60 000 ₸, новый расчёт требует уточнения: не введён процент для оплаты.',
    );
    expect(diverging('NO_BASIS', null)).toBe(
      'Утверждено 60 000 ₸, основания для неё больше нет.',
    );
    expect(diverging('MONTH_LOCKED', '7000.00')).toBe(
      'Месяц уже подтверждён, поэтому сумма 7 000 ₸ в него не вошла.',
    );
  });
});
