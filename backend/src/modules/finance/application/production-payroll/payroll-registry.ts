import type { EnumCode } from '../../../directory';
import type { Page, PageRequest } from '../../../../platform/http/page';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type { RunLine } from '../../domain/production-payroll';

/** Партнёр — внешний исполнитель: в реестре и итогах он отдельно от сотрудников (ТЗ 3.2 §7). */
export const RECIPIENT_TYPES = ['EMPLOYEE', 'PARTNER'] as const;
export type RecipientType = (typeof RECIPIENT_TYPES)[number];

/** Фильтры реестра: одни и те же для списка, итогов и расшифровки. */
export interface RegistryFilter {
  /** Только составляющие этого проекта: общий оклад в них не входит. */
  readonly projectId?: string;
  readonly employeeId?: string;
  readonly recipientType?: RecipientType;
  /** Часть имени получателя. */
  readonly q?: string;
  /** Получатели, у которых есть строка в этом состоянии. */
  readonly state?: EnumCode<'payrollLineState'>;
  /** Получатели, у которых утверждённая сумма разошлась с новым расчётом. */
  readonly diverges?: boolean;
}

/** Рассчитанные суммы по видам, в тенге. */
export interface ComponentSums {
  readonly salary: string;
  readonly projectRate: string;
  readonly pieces: string;
  readonly commission: string;
  readonly adjustments: string;
  /** Всё, кроме общего оклада: переменная часть направления. */
  readonly variable: string;
  readonly total: string;
}
/** Строки по состояниям: что вошло в сумму и что ещё нет. */
export interface StateCounts {
  readonly calculated: number;
  readonly needsClarification: number;
  readonly awaitingEvent: number;
  readonly notApplicable: number;
  readonly diverging: number;
}

export interface RecipientRow extends ComponentSums, StateCounts {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly recipientType: RecipientType;
  /** Оклад общий: сотрудник состоит и в других направлениях. */
  readonly isSalaryShared: boolean;
  /** Сумма прежней версии по тем же фильтрам; null — прежней версии нет. */
  readonly previousTotal: string | null;
  readonly change: string | null;
}
export interface RegistryTotals extends ComponentSums, StateCounts {
  readonly recipientType: RecipientType;
  readonly recipientCount: number;
}

/** Строка версии со ссылками на источники и отличием от прежней версии. */
export interface RegistryLine extends Omit<
  RunLine,
  | 'employeeId'
  | 'projectId'
  | 'projectPeriodId'
  | 'assignmentId'
  | 'paymentTermId'
> {
  readonly recipient: {
    readonly id: string;
    readonly name: string;
    readonly type: RecipientType;
  };
  readonly project: { readonly id: string; readonly name: string } | null;
  readonly period: {
    readonly id: string;
    readonly startsOn: BusinessDate;
    readonly endsOn: BusinessDate;
  } | null;
  readonly assignment: {
    readonly id: string;
    readonly roleName: string;
    readonly validFrom: BusinessDate;
    readonly validTo: BusinessDate | null;
  } | null;
  readonly term: {
    readonly id: string;
    readonly version: number;
    readonly validFrom: BusinessDate;
    readonly scheme: EnumCode<'paymentScheme'>;
  } | null;
  /** Текущее состояние начисления в реестре; null — начисления нет. */
  readonly accrualStatus: EnumCode<'accrualStatus'> | null;
  /** Версия начисления: с ней снимают поправку. */
  readonly accrualVersion: number | null;
  readonly task: { readonly id: string; readonly title: string } | null;
  /** Последняя версия, в которой строка была другой. */
  readonly previous: {
    readonly versionNo: number;
    readonly state: EnumCode<'payrollLineState'>;
    readonly amount: string | null;
  } | null;
}

/** Версия расчёта, к которой относится запрос. */
export interface RegistryRun {
  readonly id: string;
  readonly directionId: string;
  readonly month: BusinessDate;
  readonly versionNo: number;
}

/** Чтение строк версии: суммы складывает база, сами суммы заново не считаются. */
export abstract class PayrollRegistry {
  abstract recipients(
    run: RegistryRun,
    filter: RegistryFilter,
    page: PageRequest,
  ): Promise<Page<RecipientRow>>;
  /** По одной записи на тип получателя, если такие есть в выборке. */
  abstract totals(
    run: RegistryRun,
    filter: RegistryFilter,
  ): Promise<RegistryTotals[]>;
  /** Сумма прежней версии по той же выборке; null — прежней версии нет. */
  abstract previousTotal(
    run: RegistryRun,
    filter: RegistryFilter,
  ): Promise<string | null>;
  abstract lines(
    run: RegistryRun,
    filter: RegistryFilter,
    page: PageRequest,
  ): Promise<Page<RegistryLine>>;
  /** Строки прежней версии, которых в этой уже нет. */
  abstract removedLines(
    run: RegistryRun,
    filter: RegistryFilter,
    page: PageRequest,
  ): Promise<Page<RegistryLine>>;
  /** Проекты и получатели версии — для списков выбора. */
  abstract options(run: RegistryRun): Promise<{
    readonly projects: { readonly id: string; readonly name: string }[];
    readonly recipients: RegistryLine['recipient'][];
  }>;
}
