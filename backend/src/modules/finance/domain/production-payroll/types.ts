import type { EnumCode } from '../../../directory';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type { BreakdownDetails, LineInKzt } from '../accruals/accrual-line';
import type { PieceInput } from '../accruals/piece-line';
import type { PercentChoice, PercentVolume } from '../pay-percent';
import type { PayrollGap, PayrollTerm } from '../payroll-components';
import type { PayrollRules } from '../payroll-rules';

/** Отрезок дат; обе границы включительно. */
export interface DateRange {
  readonly from: BusinessDate;
  readonly to: BusinessDate;
}

/** Принятая работа вместе с позицией объёма и назначением, по которому её сдали. */
export type AcceptedWork = PieceInput['acceptance'] & {
  readonly assignmentId: string | null;
  readonly periodId: string | null;
  readonly scopeItemId: string | null;
};
export interface PlannedVolume extends PercentVolume {
  readonly scopeItemId: string;
  readonly itemName: string;
}

/** Условия отрезка участия и причина, если их нет. */
export interface SegmentInput extends DateRange {
  /** Начало отрезка условий: часть ключа строки, с датами периода не меняется. */
  readonly validFrom: BusinessDate;
  readonly term: PayrollTerm | null;
  /** Чего не хватает, когда условий нет. */
  readonly missing: PayrollGap | null;
  /** Все подходящие версии, если выбор между ними не сделан. */
  readonly candidates: readonly string[];
}

/** Участие человека или партнёра в договорном периоде проекта. */
export interface ParticipationInput {
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly projectId: string;
  readonly period: DateRange & { readonly id: string };
  /** Правила месяца, в котором начался период: ими делится сумма за период. */
  readonly periodRules: PayrollRules;
  /** Правила расчётного месяца: ими делится ставка за месяц. */
  readonly monthRules: PayrollRules;
  readonly percentChoice: PercentChoice | null;
  readonly scope: readonly PlannedVolume[];
  readonly accepted: readonly AcceptedWork[];
  readonly segments: readonly SegmentInput[];
}

/** Работа, принятая в расчётном месяце: сдельная строка живёт в месяце приёмки. */
export interface PieceWork {
  readonly employeeId: string;
  readonly projectId: string;
  readonly work: AcceptedWork;
  /** null — условий на дату приёмки нет, причина в `missing`. */
  readonly term: PayrollTerm | null;
  readonly missing: PayrollGap | null;
}

export interface SalaryPeriod {
  readonly id: string;
  readonly currency: string;
  readonly fixedAmount: string | null;
  readonly validFrom: BusinessDate;
  /** Последний день действия; null — бессрочно. */
  readonly validTo: BusinessDate | null;
}
export interface SalarySource {
  readonly employeeId: string;
  readonly isActive: boolean;
  /** Окладные условия, у которых есть хотя бы день в месяце. */
  readonly terms: readonly SalaryPeriod[];
  readonly rules: PayrollRules;
  /** Сумма за неполный месяц, внесённая финансистом. */
  readonly entered: { readonly id: string; readonly amount: string } | null;
}

/** Договорный период и факты, от которых зависит комиссия менеджера сделки. */
export interface CommissionSource {
  readonly employeeId: string;
  readonly projectId: string;
  readonly period: DateRange & { readonly id: string };
  readonly isProlongation: boolean;
  /** Условия комиссии на дату начала периода; несколько — выбор не сделан. */
  readonly terms: readonly PayrollTerm[];
  readonly signedOn: BusinessDate | null;
  readonly launchedOn: BusinessDate | null;
  /** Сумма договора в тенге: база или подсказка финансисту. */
  readonly contractAmount: string | null;
  readonly confirmation: {
    readonly id: string;
    readonly clientPaidOn: BusinessDate | null;
    readonly baseAmount: string | null;
  } | null;
}

/** Сохранённая поправка месяца: сумму вносит человек, расчёт её только учитывает. */
export interface AdjustmentSource {
  readonly accrualId: string;
  readonly employeeId: string;
  readonly projectId: string | null;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly paymentTermId: string | null;
  readonly amount: string;
  readonly reason: string;
  /** Утверждена вместе с месяцем: сумма уже не меняется. */
  readonly isApproved: boolean;
  /** Исходная строка; null — общая поправка сотрудника. */
  readonly source: {
    readonly id: string;
    readonly key: string;
    readonly kind: EnumCode<'accrualKind'>;
    readonly status: EnumCode<'accrualStatus'>;
    /** Месяц исходной строки: за него и начислена поправка. */
    readonly month: BusinessDate;
  } | null;
  /** Строка утверждённой ведомости, расхождение с которой закрывает поправка. */
  readonly corrects: {
    readonly key: string;
    readonly month: BusinessDate;
  } | null;
}

/** Производственный календарь: исключения и подтверждённые месяцы. */
export interface MonthCalendar {
  readonly exceptions: readonly {
    readonly day: BusinessDate;
    readonly isWorking: boolean;
  }[];
  readonly confirmedMonths: ReadonlySet<BusinessDate>;
}

/** Согласованный набор источников месяца: расчёт больше ничего не читает. */
export interface PayrollMonthInput {
  readonly month: BusinessDate;
  readonly calendar: MonthCalendar;
  readonly participations: readonly ParticipationInput[];
  readonly pieces: readonly PieceWork[];
  readonly salaries: readonly SalarySource[];
  readonly commissions: readonly CommissionSource[];
  readonly adjustments: readonly AdjustmentSource[];
  /** Суммы частей этого месяца, которые закрепило закрытие прошлых: ключ строки → сумма. */
  readonly carried: ReadonlyMap<string, string>;
}

export interface LineRefs {
  readonly employeeId: string;
  readonly projectId: string | null;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly paymentTermId: string | null;
  readonly taskAcceptanceId: string | null;
  readonly segmentFrom: BusinessDate | null;
  /** Номер ролика; null — строка не за отдельную единицу. */
  readonly unitNo: number | null;
}

/** Строка расчёта: одно основание, одна сумма или одна причина. */
export interface PayrollLine extends LineRefs {
  /** Ключ основания: один и тот же при любом повторе расчёта (ADR-36 п. 2). */
  readonly key: string;
  readonly kind: EnumCode<'accrualKind'>;
  readonly state: EnumCode<'payrollLineState'>;
  /** В тенге; null — суммы нет: причина в `gaps` или событие не наступило. */
  readonly amount: string | null;
  readonly gaps: readonly PayrollGap[];
  readonly details: BreakdownDetails;
  /** Что записать в реестр начислений; null — начисления нет или оно уже записано. */
  readonly entry: LineInKzt | null;
  /** Уже существующая строка реестра: у поправки. */
  readonly accrualId: string | null;
}
