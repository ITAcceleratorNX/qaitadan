import type { BusinessDate } from '../../../platform/time/business-date';
import type { PieceInput } from '../domain/accruals/piece-line';
import type { PercentChoice, PercentVolume } from '../domain/pay-percent';
import type { PayrollTerm } from '../domain/payroll-components';
import type { DateRange } from '../domain/production-payroll';
import type { TermSegment } from '../domain/term-segments';

/**
 * Какие назначения нужны; незаданное поле не ограничивает. Договорный период выбирает
 * `periodId` или даты `during`, которые он пересекает.
 */
export interface PayrollInputFilter {
  readonly directionId?: string;
  readonly projectId?: string;
  readonly employeeIds?: readonly string[];
  readonly assignmentIds?: readonly string[];
  readonly periodId?: string;
  readonly during?: DateRange;
}

/** Получатель оплаты: человек или организация из реестра; учётная запись CRM не нужна. */
export interface PayrollRecipient {
  readonly employeeId: string;
  readonly fullName: string;
  readonly category: string;
  readonly isOrganization: boolean;
}

/** Участие в договорном периоде проекта — одна строка входных данных. */
export interface ParticipationSource {
  readonly assignment: {
    readonly id: string;
    readonly version: number;
    readonly validFrom: BusinessDate;
    /** Первый день без участника; null — бессрочно. */
    readonly validTo: BusinessDate | null;
    readonly projectRoleId: string;
    readonly roleCode: string;
    readonly roleName: string;
    readonly specializationId: string | null;
  };
  readonly recipient: PayrollRecipient;
  readonly project: {
    readonly id: string;
    readonly name: string;
    readonly directionId: string;
  };
  readonly period: {
    readonly id: string;
    readonly startsOn: BusinessDate;
    readonly endsOn: BusinessDate;
  };
  readonly terms: readonly TermSegment[];
}

export interface ScopeVolume extends PercentVolume {
  readonly assignmentId: string;
  readonly periodId: string;
  readonly scopeItemId: string;
  readonly itemName: string;
  readonly reserved: string;
}
export type AcceptedResult = PieceInput['acceptance'] & {
  readonly assignmentId: string;
  readonly periodId: string;
  readonly scopeItemId: string | null;
  /** Условия, закреплённые при приёмке; null — тогда ставки не было. */
  readonly paymentTermId: string | null;
};
export interface StoredChoice extends PercentChoice {
  readonly assignmentId: string;
  readonly periodId: string;
  readonly periodStartsOn: BusinessDate;
}
/** Базовые условия сотрудника со сроком: последний день действия, null — бессрочно. */
export interface BaseTerm {
  readonly employeeId: string;
  readonly specializationId: string | null;
  readonly directionId: string | null;
  readonly validFrom: BusinessDate;
  readonly validTo: BusinessDate | null;
  readonly term: PayrollTerm;
}

/**
 * Чтение источников оплаты. Таблицы проектов и задач читаются напрямую: импорт Projects из
 * Finance дал бы цикл модулей (ADR-29 D1). Каждый метод — один запрос на весь набор.
 */
export abstract class PayrollInputSources {
  /** Подтверждённые участия, которые пересекают выбранные договорные периоды. */
  abstract participations(
    filter: PayrollInputFilter,
  ): Promise<ParticipationSource[]>;
  abstract volumes(
    assignmentIds: readonly string[],
    periodIds: readonly string[],
  ): Promise<ScopeVolume[]>;
  abstract results(
    assignmentIds: readonly string[],
    periodIds: readonly string[],
  ): Promise<AcceptedResult[]>;
  /** Последнее решение по проценту за каждый период назначения. */
  abstract choices(assignmentIds: readonly string[]): Promise<StoredChoice[]>;
  abstract terms(ids: readonly string[]): Promise<PayrollTerm[]>;
  abstract baseTerms(employeeIds: readonly string[]): Promise<BaseTerm[]>;
  /** Действующие сотрудники направления с окладом или комиссией на дату. */
  abstract paidEmployees(
    directionId: string,
    date: BusinessDate,
  ): Promise<PayrollRecipient[]>;
}
