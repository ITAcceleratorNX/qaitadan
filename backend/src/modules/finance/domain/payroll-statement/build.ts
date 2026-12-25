import {
  type BusinessDate,
  firstDayOfMonth,
} from '../../../../platform/time/business-date';
import { monthKey } from '../accruals/accrual-line';
import { lineBasis, type RateMonth } from '../production-payroll';
import type {
  EmployeeHome,
  SalaryHome,
  StatementLine,
  StatementSection,
  StatementSource,
} from './types';

export interface StatementInput {
  readonly month: BusinessDate;
  readonly lines: readonly StatementSource[];
  /** Внешние исполнители среди получателей. */
  readonly partners: ReadonlySet<string>;
  /** Получатели строк без проекта; кого здесь нет, тот учитывается в этой ведомости. */
  readonly homes: ReadonlyMap<string, EmployeeHome>;
  /** Строки без проекта, которые уже утвердила ведомость другого направления: ID начисления → направление. */
  readonly settledElsewhere: ReadonlyMap<string, string>;
  /** Суммы, которые зафиксировало закрытие прошлых месяцев, по ключу части. */
  readonly fixed: ReadonlyMap<string, string>;
}

/**
 * Ведомость из строк расчёта 3.2 (ADR-37 п. 1–2): сама ничего не считает, только относит строку
 * к разделу и добавляет будущие части ставок. Каждое основание расчёта попадает в неё ровно раз.
 */
export function buildStatement(input: StatementInput): StatementLine[] {
  return input.lines
    .flatMap((line) => [ownLine(line, input), ...futureLines(line, input)])
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}

function ownLine(
  line: StatementSource,
  { month, partners, homes, settledElsewhere }: StatementInput,
): StatementLine {
  const { source, corrects } = line.details as {
    source?: AdjustedLine | null;
    corrects?: Pick<AdjustedLine, 'month'>;
  };
  const placed = {
    ...line,
    isPartner: partners.has(line.employeeId),
    salaryDirectionId: null,
    // Поздняя поправка относится к месяцу исходной строки, а выплачивается в этом
    workMonth:
      (line.kind === 'ADJUSTMENT' && (source ?? corrects)?.month) || month,
  };
  if (line.projectId !== null)
    return { ...placed, section: rateSection(line, month) };
  const directionId = settledElsewhere.get(line.accrualId ?? '');
  if (directionId)
    return { ...placed, ...atHome({ kind: 'ELSEWHERE', directionId }) };
  const home = homes.get(line.employeeId);
  const toSalary = line.kind === 'SALARY' || source?.kind === 'SALARY';
  return { ...placed, ...atHome(toSalary ? home?.salary : home?.general) };
}

/** Исходная строка поправки в снимке расчёта. */
interface AdjustedLine {
  readonly kind: StatementSource['kind'];
  readonly month?: BusinessDate;
}

function atHome(
  home: SalaryHome = { kind: 'HERE' },
): Pick<StatementLine, 'section' | 'salaryDirectionId'> {
  switch (home.kind) {
    case 'HERE':
      return { section: 'CURRENT', salaryDirectionId: null };
    case 'ELSEWHERE':
      return { section: 'SEPARATE', salaryDirectionId: home.directionId };
    case 'UNDECIDED':
      return { section: 'UNDECIDED', salaryDirectionId: null };
  }
}

/** Ставка за месяц в следующем месяце — новое начисление; остаток бывает только у ставки за период. */
function rateSection(
  line: StatementSource,
  month: BusinessDate,
): StatementSection {
  if (line.kind !== 'PROJECT_RATE') return 'CURRENT';
  const { rateBasis, months, segment } = rateBasisOf(line);
  if (rateBasis !== 'CONTRACT_PERIOD') return 'CURRENT';
  // Суммы ещё нет: месяц начала берём по датам отрезка
  const first = months[0]?.month ?? (segment && firstDayOfMonth(segment.from));
  return first && first < month ? 'INCOMING' : 'CURRENT';
}

function futureLines(
  line: StatementSource,
  { month, partners, fixed }: StatementInput,
): StatementLine[] {
  if (line.kind !== 'PROJECT_RATE' || line.state !== 'CALCULATED') return [];
  const { months, ...basis } = rateBasisOf(line);
  return months
    .filter((part) => part.month > month)
    .map((part) => {
      const key = partKey(line.key, part.month);
      return {
        ...line,
        key,
        section: 'FUTURE',
        isPartner: partners.has(line.employeeId),
        salaryDirectionId: null,
        workMonth: part.month,
        // Начисление создаст расчёт того месяца с этим же ключом
        accrualId: null,
        amount: fixed.get(key) ?? part.amount,
        details: {
          ...basis,
          part: { from: part.from, to: part.to },
          workingDays: part.workingDays,
        },
      };
    });
}

/** Ключ той же части ставки в другом месяце: месяц в нём последний (ADR-36 п. 2). */
export const partKey = (key: string, month: BusinessDate) =>
  `${key.slice(0, key.lastIndexOf(':') + 1)}${monthKey(month)}`;

/** Сумма зависит от процента: до конца периода она ещё изменится. */
export const dependsOnPercent = ({ details }: Pick<StatementLine, 'details'>) =>
  (details as { percentApplied?: boolean }).percentApplied === true;

function rateBasisOf({ kind, details }: StatementSource) {
  const { formula, scheme, rate, rateBasis, period, months, percent } =
    lineBasis(kind, details);
  const { segment } = details as { segment?: Pick<RateMonth, 'from' | 'to'> };
  return {
    formula,
    paymentTermId: details.paymentTermId,
    scheme,
    rate,
    rateBasis,
    period,
    segment,
    months,
    percentApplied: percent !== null,
  };
}
