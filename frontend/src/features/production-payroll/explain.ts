import { compare } from '../../shared/lib/decimal';
import {
  formatDate,
  formatMoney,
  formatQuantity,
  signedMoney,
} from '../../shared/lib/format';
import type { EnumName } from '../references/ReferencesContext';
import type { Basis, BasisLine, Line } from './api';

type Label = (name: EnumName, code: string) => string;
type Sentences = (string | false | null)[];

/** Подпись справочника внутри фразы: «Выполнение плана» → «выполнение плана». */
const inline = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const dates = ({ from, to }: { from: string; to: string }) =>
  `${formatDate(from)} — ${formatDate(to)}`;
const same = (a: string | null, b: string | null) =>
  a !== null && b !== null && compare(a, b) === 0;

/** Название строки: по нему её узнают в расшифровке и в причине поправки. */
export function lineTitle(
  line: Pick<BasisLine, 'kind' | 'basis' | 'task'>,
  label: Label,
): string {
  const { basis } = line;
  if (line.kind !== 'PER_UNIT') return label('accrualKind', line.kind);
  const name = line.task?.title ?? label('accrualKind', line.kind);
  return basis.unitNo === null
    ? name
    : `${name}, ролик № ${String(basis.unitNo)}`;
}

/** Рабочие дни части: у полного периода говорить о них незачем. */
const share = ({
  workingDays,
  wholeDays,
}: Pick<Basis, 'workingDays' | 'wholeDays'>) =>
  workingDays !== null && wholeDays !== null && workingDays !== wholeDays
    ? `${String(workingDays)} из ${String(wholeDays)} рабочих дней`
    : null;

const MEASURED: Partial<
  Record<NonNullable<NonNullable<Basis['percent']>['source']>, string>
> = {
  PLAN_COMPLETION: 'Выполнение',
  VOLUME_SHARE: 'Доля',
  MANUAL: 'Внесённый процент',
};

function percentText(basis: Basis, label: Label): Sentences {
  const { percent, rate } = basis;
  if (!percent)
    return [rate !== null && 'Процент не применяется, ставка полная.'];
  const { source, measured, payable, overLimitRule, choiceReason } = percent;
  return [
    source && `Условие — ${inline(label('payPercentSource', source))}.`,
    ...basis.volumes.map(
      ({ itemName, plan, accepted }) =>
        `${itemName}: ${plan === null ? 'план не распределён' : `по плану ${formatQuantity(plan)}`}, принято ${formatQuantity(accepted)}.`,
    ),
    source &&
      measured !== null &&
      `${MEASURED[source] ?? 'Процент'} — ${formatQuantity(measured)} %.`,
    payable !== null &&
      !same(payable, measured) &&
      `К оплате ${formatQuantity(payable)} %${
        overLimitRule
          ? `: ${inline(label('overLimitRule', overLimitRule))}`
          : ''
      }.`,
    choiceReason && `Решение по назначению: ${choiceReason}.`,
  ];
}

function projectText({ basis, state }: BasisLine, label: Label): Sentences {
  if (state === 'NOT_APPLICABLE')
    return ['Участие в этом проекте отдельно не оплачивается.'];
  const { rate, rateBasis, currency, part } = basis;
  const worked = share(basis);
  return [
    rate !== null &&
      `Ставка ${formatMoney(rate, currency)}${
        rateBasis ? ` ${inline(label('paymentRateBasis', rateBasis))}` : ''
      }.`,
    worked && part && `За ${dates(part)}: ${worked}.`,
    ...percentText(basis, label),
  ];
}

function pieceText({ basis }: BasisLine): Sentences {
  const { acceptedOn, quantity, rate, currency, durationSeconds } = basis;
  return [
    acceptedOn && `Работа принята ${formatDate(acceptedOn)}.`,
    durationSeconds !== null && `Длительность ${String(durationSeconds)} с.`,
    rate !== null &&
      (quantity === null || same(quantity, '1')
        ? `Тариф ${formatMoney(rate, currency)}.`
        : `${formatQuantity(quantity)} × ${formatMoney(rate, currency)}.`),
  ];
}

function salaryText({ basis }: BasisLine): Sentences {
  const { rate, currency, enteredAmount, salaryParts } = basis;
  if (enteredAmount !== null)
    return [
      `Сумму за неполный месяц внёс финансист: ${formatMoney(enteredAmount)}.`,
    ];
  const partial =
    salaryParts.length > 1 || salaryParts.some((part) => share(part) !== null);
  if (!partial)
    return [rate !== null && `Оклад ${formatMoney(rate, currency)} за месяц.`];
  return salaryParts.map((part) =>
    [
      `За ${dates(part)}: `,
      part.fixedAmount === null
        ? 'оклад не указан'
        : `оклад ${formatMoney(part.fixedAmount, currency)}`,
      share(part) ? `, ${share(part) ?? ''}` : '',
      '.',
    ].join(''),
  );
}

function commissionText({ basis }: BasisLine, label: Label): Sentences {
  const { commission: c } = basis;
  if (!c) return [];
  return [
    c.percent !== null &&
      `${formatQuantity(c.percent)} % от ${
        c.baseAmount === null ? 'базы' : formatMoney(c.baseAmount)
      }${c.base ? ` (${inline(label('commissionBase', c.base))})` : ''}.`,
    c.event &&
      `Событие — ${inline(label('commissionEvent', c.event))}: ${
        c.eventOn ? formatDate(c.eventOn) : 'ещё не наступило'
      }.`,
    c.isProlongation && 'Это продление договора.',
    c.baseAmount === null &&
      c.contractAmount !== null &&
      `Сумма договора — ${formatMoney(c.contractAmount)}: подсказка, а не база комиссии.`,
  ];
}

const adjustmentText = ({ basis: { adjustment } }: BasisLine): Sentences =>
  adjustment
    ? [
        adjustment.sourceKey
          ? 'Поправка к начислению, само оно не изменилось.'
          : 'Общая поправка получателя.',
        `Причина: ${adjustment.reason}`,
      ]
    : [];

const TEXT: Record<Line['kind'], (line: BasisLine, label: Label) => Sentences> =
  {
    SALARY: salaryText,
    PROJECT_RATE: projectText,
    PER_UNIT: pieceText,
    COMMISSION: commissionText,
    ADJUSTMENT: adjustmentText,
    BONUS: () => [],
    MANUAL: () => [],
  };

function currencyText({
  amountInCurrency,
  currency,
  fxRate,
  fxRateDate,
}: Basis) {
  if (amountInCurrency === null || fxRate === null || currency === 'KZT')
    return null;
  return `${formatMoney(amountInCurrency, currency)} × курс ${formatQuantity(fxRate)}${
    fxRateDate ? ` на ${formatDate(fxRateDate)}` : ''
  }.`;
}

/** Чем строка отличается от прежней версии, где она была другой. */
export function changeText(
  { previous, change, state }: Line,
  label: Label,
): string | null {
  if (!previous) return null;
  const version = `версия ${String(previous.versionNo)}`;
  if (previous.amount === null)
    return `Раньше — «${label('payrollLineState', previous.state)}» (${version}).`;
  const before = `Было ${formatMoney(previous.amount)} (${version})`;
  if (change !== null && compare(change, '0') !== 0)
    return `${before}, изменение ${signedMoney(change)}.`;
  // Сумма та же — изменились исходные данные; суммы больше нет — видно, какой она была
  return state === 'CALCULATED' ? null : `${before}.`;
}

/** Остаток закрепило закрытие прошлого месяца: новые данные его уже не меняют. */
const carryoverText = ({ carryover }: Basis) =>
  carryover &&
  `Сумму закрепило закрытие прошлого месяца${
    same(carryover.amount, carryover.calculatedAmount)
      ? ''
      : `, по новым данным было бы ${formatMoney(carryover.calculatedAmount)}`
  }.`;

/**
 * Объяснение суммы словами (ТЗ 3.2 §7): тариф, условие, объёмы, дни и результат. Числа — из
 * снимка расчёта, здесь ничего не вычисляется. `result` — как назвать сумму: будущую часть ещё
 * не начислили.
 */
export function explainBasis(
  line: BasisLine,
  label: Label,
  result = 'Начислено',
): string[] {
  return [
    ...TEXT[line.kind](line, label),
    currencyText(line.basis),
    carryoverText(line.basis),
    line.amount !== null &&
      line.kind !== 'ADJUSTMENT' &&
      `${result} ${formatMoney(line.amount)}.`,
  ].filter((text): text is string => Boolean(text));
}

/** Строка расчёта: ещё и чем она отличается от прежней версии. */
export const explainLine = (line: Line, label: Label): string[] => [
  ...explainBasis(line, label),
  ...[changeText(line, label)].flatMap((text) => text ?? []),
];

/** Почему утверждённая сумма разошлась с новым расчётом и что с этим делать. */
export function divergenceText(
  { divergence, amount, calculatedAmount }: Line,
  label: Label,
): string | null {
  if (!divergence) return null;
  const now =
    calculatedAmount === null
      ? divergence.gaps.length > 0
        ? `новый расчёт требует уточнения: ${divergence.gaps
            .map((gap) => inline(label('accrualBlocker', gap)))
            .join(', ')}`
        : 'основания для неё больше нет'
      : `новый расчёт — ${formatMoney(calculatedAmount)}`;
  return divergence.reason === 'MONTH_LOCKED'
    ? `Месяц уже подтверждён, поэтому сумма ${formatMoney(calculatedAmount ?? '0')} в него не вошла.`
    : `Утверждено ${formatMoney(amount ?? '0')}, ${now}.`;
}
