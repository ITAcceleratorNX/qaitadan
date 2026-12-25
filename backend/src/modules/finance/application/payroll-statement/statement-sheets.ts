import { MoneyDecimal } from '../../../../platform/money/money';
import type { XlsxSheet, XlsxValue } from '../../../../platform/files/xlsx';
import { type EnumCode, enumLabel } from '../../../directory';
import {
  type CarryoverPlan,
  isPayable,
  type StatementStatus,
} from '../../domain/payroll-statement';
import { lineBasis, type LineBasis } from '../../domain/production-payroll';
import type {
  StatementRecipient,
  StatementRegistryLine,
} from './statement-registry';

export interface StatementFile {
  readonly head: {
    readonly directionName: string;
    readonly month: string;
    readonly status: StatementStatus;
    readonly revision: number;
    /** Действующая версия: прежняя уже не станет окончательной. */
    readonly isActiveRevision: boolean;
    readonly runVersionNo: number;
    readonly composedAt: Date;
    readonly closedAt: Date | null;
  };
  readonly recipients: readonly StatementRecipient[];
  readonly lines: readonly StatementRegistryLine[];
  readonly carryovers: readonly CarryoverPlan[];
}

/** Окончательный только файл закрытого месяца: до него суммы ещё могут обновить. */
export const isFinal = ({
  status,
  isActiveRevision,
}: StatementFile['head']): boolean => status === 'CLOSED' && isActiveRevision;

/** Книга ведомости (ТЗ 3.3 §6): вся версия, без фильтров экрана. Суммы — из сохранённых строк. */
export function statementSheets(file: StatementFile): XlsxSheet[] {
  const title = titleOf(file.head);
  const ofType = (type: StatementRecipient['recipientType']) => ({
    recipients: file.recipients.filter((row) => row.recipientType === type),
    lines: file.lines.filter(
      ({ recipient, section }) =>
        recipient.type === type && section !== 'FUTURE',
    ),
  });
  const employees = ofType('EMPLOYEE');
  return [
    summarySheet(title, employees.recipients),
    linesSheet('Начисления', title, employees.lines),
    carryoverSheet(title, file),
    linesSheet('Партнёры', title, ofType('PARTNER').lines),
  ];
}

export const statementFileName = (
  directionCode: string,
  head: StatementFile['head'],
) =>
  [
    'payroll',
    directionCode,
    head.month.slice(0, 7),
    `v${String(head.revision)}`,
    isFinal(head) ? 'final' : 'preliminary',
  ].join('_') + '.xlsx';

function titleOf(head: StatementFile['head']): string[] {
  const status = enumLabel('payrollStatementStatus', head.status);
  return [
    `Ведомость ${head.directionName}, ${monthName(head.month)}`,
    [
      isFinal(head)
        ? `Окончательно: ${status.toLowerCase()} ${moment(head.closedAt)}`
        : `Предварительно: ${head.isActiveRevision ? status.toLowerCase() : 'есть более новая версия'}`,
      `версия ${String(head.revision)} от ${moment(head.composedAt)}`,
      `расчёт версии ${String(head.runVersionNo)}`,
    ].join(' · '),
  ];
}

const monthName = (month: string) =>
  new Date(`${month}T00:00:00Z`).toLocaleDateString('ru-RU', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });
const moment = (at: Date | null) =>
  at?.toLocaleString('ru-RU', {
    timeZone: 'Asia/Almaty',
    dateStyle: 'short',
    timeStyle: 'short',
  }) ?? '—';

const total = (amounts: readonly (string | null)[]) =>
  amounts
    .reduce((sum, amount) => sum.plus(amount ?? 0), new MoneyDecimal(0))
    .toFixed(2);

const SUMS = [
  ['salary', 'Оклад, ₸'],
  ['projectRate', 'Ставки за проекты, ₸'],
  ['pieces', 'Сдельная оплата, ₸'],
  ['commission', 'Комиссия, ₸'],
  ['adjustments', 'Премии и поправки, ₸'],
  ['accrued', 'Начислено за месяц, ₸'],
  ['incoming', 'Входящий остаток, ₸'],
  ['payable', 'К выплате, ₸'],
  ['future', 'Будущий остаток, ₸'],
] as const satisfies readonly (readonly [keyof StatementRecipient, string])[];

function summarySheet(
  title: readonly string[],
  rows: readonly StatementRecipient[],
): XlsxSheet {
  return {
    name: 'Свод',
    title,
    columns: [
      { header: 'Сотрудник', type: 'text', width: 30 },
      { header: 'ID сотрудника', type: 'text', width: 38 },
      ...SUMS.map(([, header]) => ({ header, type: 'money' as const })),
      { header: 'Замечания', type: 'number', width: 12 },
    ],
    rows: [
      ...rows.map((row) => [
        row.employeeName,
        row.employeeId,
        ...SUMS.map(([key]) => row[key]),
        row.issueCount,
      ]),
      [
        `Итого: сотрудников — ${String(rows.length)}`,
        null,
        ...SUMS.map(([key]) => total(rows.map((row) => row[key]))),
        rows.reduce((sum, { issueCount }) => sum + issueCount, 0),
      ],
    ],
  };
}

const LINE_COLUMNS: XlsxSheet['columns'] = [
  { header: 'Получатель', type: 'text', width: 30 },
  { header: 'ID получателя', type: 'text', width: 38 },
  { header: 'Вид', type: 'text', width: 22 },
  { header: 'Раздел', type: 'text', width: 22 },
  { header: 'Состояние', type: 'text', width: 22 },
  { header: 'Проект', type: 'text', width: 30 },
  { header: 'ID проекта', type: 'text', width: 38 },
  { header: 'Роль', type: 'text', width: 22 },
  { header: 'Месяц работы', type: 'date', width: 14 },
  { header: 'Период с', type: 'date', width: 12 },
  { header: 'Период по', type: 'date', width: 12 },
  { header: 'Часть с', type: 'date', width: 12 },
  { header: 'Часть по', type: 'date', width: 12 },
  { header: 'Дни части', type: 'number', width: 10 },
  { header: 'Дни целого', type: 'number', width: 10 },
  { header: 'Ставка', type: 'money' },
  { header: 'Валюта ставки', type: 'text', width: 10 },
  { header: 'Процент', type: 'money', width: 10 },
  { header: 'Количество', type: 'money', width: 12 },
  { header: 'Пояснение', type: 'text', width: 50 },
  { header: 'К выплате, ₸', type: 'money' },
  { header: 'Не входит в выплату, ₸', type: 'money', width: 22 },
  { header: 'ID основания', type: 'text', width: 60 },
  { header: 'ID начисления', type: 'text', width: 38 },
];
const PAYABLE = LINE_COLUMNS.findIndex(
  ({ header }) => header === 'К выплате, ₸',
);

function linesSheet(
  name: string,
  title: readonly string[],
  lines: readonly StatementRegistryLine[],
): XlsxSheet {
  const totals = LINE_COLUMNS.map((_, index): XlsxValue => {
    if (index === 0) return 'Итого';
    return index === PAYABLE
      ? total(lines.filter(isPayable).map(({ amount }) => amount))
      : null;
  });
  return {
    name,
    title,
    columns: LINE_COLUMNS,
    rows: [...lines.map(lineRow), totals],
  };
}

function lineRow(line: StatementRegistryLine): XlsxValue[] {
  const basis = lineBasis(line.kind, line.details);
  const inPayout = isPayable(line);
  return [
    line.recipient.name,
    line.recipient.id,
    label('accrualKind', line.kind),
    label('payrollStatementSection', line.section),
    label('payrollLineState', line.state),
    line.project?.name ?? null,
    line.project?.id ?? null,
    line.assignment?.roleName ?? null,
    line.workMonth,
    line.period?.startsOn ?? null,
    line.period?.endsOn ?? null,
    basis.part?.from ?? null,
    basis.part?.to ?? null,
    basis.workingDays,
    basis.wholeDays,
    basis.rate,
    basis.rate === null ? null : basis.currency,
    basis.percent?.payable ?? basis.commission?.percent ?? null,
    basis.quantity,
    explanation(line, basis),
    inPayout ? line.amount : null,
    inPayout ? null : line.amount,
    line.key,
    line.accrualId,
  ];
}

/** Чего не хватает, почему поправка и где учтён оклад — то, что на экране видно в расшифровке. */
const explanation = (line: StatementRegistryLine, basis: LineBasis) =>
  [
    ...line.gaps.map((gap) => label('accrualBlocker', gap)),
    ...(basis.adjustment ? [basis.adjustment.reason] : []),
    ...(line.salaryDirection
      ? [`Учитывает ведомость «${line.salaryDirection.name}»`]
      : []),
    ...(basis.carryover ? ['Сумму закрепило закрытие прошлого месяца'] : []),
    ...(line.task ? [`Работа: ${line.task.title}`] : []),
  ].join('; ') || null;

function carryoverSheet(
  title: readonly string[],
  { head, lines, carryovers }: StatementFile,
): XlsxSheet {
  const plans = new Map(carryovers.map((plan) => [plan.key, plan]));
  const moved = lines.filter(
    ({ section }) => section === 'INCOMING' || section === 'FUTURE',
  );
  const isIncoming = ({ section }: StatementRegistryLine) =>
    section === 'INCOMING';
  return {
    name: 'Переносы',
    title,
    columns: [
      { header: 'Остаток', type: 'text', width: 20 },
      { header: 'Передаёт месяц', type: 'date', width: 14 },
      { header: 'Выплачивает месяц', type: 'date', width: 16 },
      { header: 'Получатель', type: 'text', width: 30 },
      { header: 'ID получателя', type: 'text', width: 38 },
      { header: 'Тип получателя', type: 'text', width: 16 },
      { header: 'Проект', type: 'text', width: 30 },
      { header: 'ID проекта', type: 'text', width: 38 },
      { header: 'ID части', type: 'text', width: 60 },
      { header: 'Состояние', type: 'text', width: 36 },
      { header: 'Сумма, ₸', type: 'money' },
    ],
    rows: moved.map((line) => [
      label('payrollStatementSection', line.section),
      isIncoming(line)
        ? (line.carryover?.sourceMonth ?? firstMonth(line))
        : head.month,
      line.workMonth,
      line.recipient.name,
      line.recipient.id,
      line.recipient.type === 'PARTNER' ? 'Партнёр' : 'Сотрудник',
      line.project?.name ?? null,
      line.project?.id ?? null,
      line.key,
      isIncoming(line) ? 'В выплате этого месяца' : futureState(plans, line),
      line.amount,
    ]),
  };
}

/** Исходный месяц ещё не закрыт: берётся месяц, с которого началась ставка. */
const firstMonth = ({ kind, details }: StatementRegistryLine) =>
  lineBasis(kind, details).months[0]?.month ?? null;

function futureState(
  plans: ReadonlyMap<string, CarryoverPlan>,
  { key }: StatementRegistryLine,
): string {
  const plan = plans.get(key);
  if (!plan) return 'Не передан';
  const amount = plan.isAmountFixed
    ? 'сумма закреплена'
    : 'сумму посчитает следующий месяц';
  return `${plan.state === 'RECORDED' ? 'Передан' : 'Передаст закрытие'}: ${amount}`;
}

const label = (
  name:
    | 'accrualKind'
    | 'payrollStatementSection'
    | 'payrollLineState'
    | 'accrualBlocker',
  code:
    | EnumCode<'accrualKind'>
    | EnumCode<'payrollStatementSection'>
    | EnumCode<'payrollLineState'>
    | EnumCode<'accrualBlocker'>,
) => enumLabel(name, code);
