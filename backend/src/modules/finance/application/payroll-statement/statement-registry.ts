import type { Page, PageRequest } from '../../../../platform/http/page';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type {
  ComparedLine,
  GroupTotals,
  StatementLine,
  StatementSection,
} from '../../domain/payroll-statement';
import type {
  ComponentSums,
  RecipientType,
  RegistryFilter,
  RegistryLine,
} from '../production-payroll/payroll-registry';

/** Фильтры списка: на действия со всей ведомостью и на её итоги они не влияют. */
export interface StatementFilter extends Pick<
  RegistryFilter,
  'projectId' | 'employeeId' | 'recipientType' | 'q'
> {
  /** Получатели, у которых есть строка этого раздела; в расшифровке — сами строки. */
  readonly section?: StatementSection;
  /** Только то, что мешает утвердить. */
  readonly issues?: boolean;
}
/** Версия, к которой относится запрос. */
export interface StatementVersionRef {
  readonly statementId: string;
  readonly revision: number;
}

/** Суммы одного получателя: виды — из начислений месяца, остатки отдельно. */
export interface StatementSums
  extends
    Pick<
      ComponentSums,
      'salary' | 'projectRate' | 'pieces' | 'commission' | 'adjustments'
    >,
    Omit<GroupTotals, 'recipientCount'> {
  readonly issueCount: number;
  readonly awaitingCount: number;
  readonly separateCount: number;
}
export interface StatementRecipient extends StatementSums {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly recipientType: RecipientType;
}
export interface StatementGroup extends StatementSums {
  readonly recipientType: RecipientType;
  readonly recipientCount: number;
}

type LineRefs =
  | 'recipient'
  | 'project'
  | 'period'
  | 'assignment'
  | 'term'
  | 'task'
  | 'accrualStatus'
  | 'accrualVersion';
export interface StatementRegistryLine
  extends
    Pick<RegistryLine, LineRefs>,
    Pick<
      StatementLine,
      | 'key'
      | 'section'
      | 'kind'
      | 'state'
      | 'workMonth'
      | 'accrualId'
      | 'amount'
      | 'gaps'
      | 'details'
    > {
  /** Чья ведомость учитывает оклад — у раздела «Учтён отдельно». */
  readonly salaryDirection: {
    readonly id: string;
    readonly name: string;
  } | null;
  /** Закрытие месяца, которое передало эту часть; null — исходный месяц ещё не закрыт. */
  readonly carryover: {
    readonly statementId: string;
    readonly sourceMonth: BusinessDate;
    readonly targetMonth: BusinessDate;
    readonly amount: string;
    readonly isAmountFixed: boolean;
  } | null;
}
export type NamedRef = { readonly id: string; readonly name: string };

/** Чтение сохранённых версий: суммы складывает база, расчёт не повторяется. */
export abstract class StatementRegistry {
  abstract recipients(
    version: StatementVersionRef,
    filter: StatementFilter,
    page: PageRequest,
  ): Promise<Page<StatementRecipient>>;
  /** По одной записи на тип получателя, если такие есть в выборке. */
  abstract totals(
    version: StatementVersionRef,
    filter: StatementFilter,
  ): Promise<StatementGroup[]>;
  abstract lines(
    version: StatementVersionRef,
    filter: StatementFilter,
    page: PageRequest,
  ): Promise<Page<StatementRegistryLine>>;
  /** Проекты и получатели версии — для списков выбора. */
  abstract options(version: StatementVersionRef): Promise<{
    readonly projects: NamedRef[];
    readonly recipients: RegistryLine['recipient'][];
  }>;
  /** Все строки версии для сравнения. */
  abstract compared(version: StatementVersionRef): Promise<ComparedLine[]>;
  abstract names(ids: {
    readonly employees: readonly string[];
    readonly projects: readonly string[];
  }): Promise<{
    readonly recipients: ReadonlyMap<string, RegistryLine['recipient']>;
    readonly projects: ReadonlyMap<string, NamedRef>;
  }>;
}
