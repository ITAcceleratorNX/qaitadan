import type { AccessContext } from '../../../access/policy';

/** Фильтры обзора (ТЗ «Пролонгация и аналитика» §5.1). Даты — деловые, Asia/Almaty. */
export interface AnalyticsFilter {
  /** По умолчанию — начало текущего месяца. */
  readonly from?: string;
  /** По умолчанию — сегодня. */
  readonly to?: string;
  readonly directionId?: string;
  /** Ответственный сделки или проекта (учётная запись). */
  readonly responsibleUserId?: string;
}

/** Дата снимка для текущих состояний: стадии, действующие проекты, назначения. */
export interface AnalyticsQuery extends AnalyticsFilter {
  readonly from: string;
  readonly to: string;
  readonly today: string;
}

export interface Counted {
  readonly key: string;
  readonly name: string;
  readonly count: number;
}

export interface SalesFacts {
  readonly newDeals: number;
  readonly byStage: readonly Counted[];
  readonly lostDeals: number;
  readonly lostReasons: readonly Counted[];
  /** null — нет права на договоры. */
  readonly signedContracts: {
    readonly count: number;
    /** Сумма в ₸; null — у части договоров нет курса (не рассчитано). */
    readonly amountKzt: string | null;
    readonly withoutRate: number;
  } | null;
}

export interface ProjectRow {
  readonly projectId: string;
  readonly name: string;
  readonly status: string;
  readonly directionId: string;
  readonly directionName: string;
  readonly responsibleName: string | null;
  readonly teamSize: number;
  readonly prolongationDueOn: string | null;
  /** Сумма договора текущего периода в ₸; undefined — нет права, null — нет курса или версии. */
  readonly amountKzt?: string | null;
}

export interface PlanFactRow {
  readonly projectId: string;
  readonly projectName: string;
  readonly periodId: string;
  readonly periodStartsOn: string;
  readonly periodEndsOn: string;
  readonly item: string;
  readonly workUnitName: string;
  /** Договорный объём позиции; null — объём не задан. */
  readonly planned: string | null;
  /** Персональный план: сумма распределённых исполнителям объёмов; null — не распределено. */
  readonly personalPlan: string | null;
  readonly accepted: string;
}

export interface TeamFacts {
  readonly activeAssignments: number;
  readonly employees: readonly {
    readonly employeeId: string;
    readonly fullName: string;
    readonly projects: number;
  }[];
  readonly planFact: readonly PlanFactRow[];
}

export interface FinanceFacts {
  /** null — нет права на начисления. */
  readonly accruals: {
    readonly confirmedKzt: string;
    readonly preliminaryKzt: string;
    readonly count: number;
  } | null;
  /** null — нет права на маржу. */
  readonly economics: {
    readonly periods: number;
    readonly calculated: number;
    readonly plannedRevenue: string;
    readonly costTotal: string;
    readonly margin: string;
  } | null;
}

export interface ProlongationFacts {
  readonly upcoming: number;
  readonly overdue: number;
  readonly extended: number;
  readonly notExtended: number;
  readonly reasons: readonly Counted[];
}

/**
 * Чтение фактов для обзора. Каждый метод сначала ограничивает записи областью права,
 * потом фильтрами (§5.1), и только потом считает: агрегат не видит чужого.
 */
export abstract class AnalyticsReader {
  abstract sales(access: AccessContext, q: AnalyticsQuery): Promise<SalesFacts>;
  abstract projects(
    access: AccessContext,
    q: AnalyticsQuery,
  ): Promise<readonly ProjectRow[]>;
  abstract team(access: AccessContext, q: AnalyticsQuery): Promise<TeamFacts>;
  abstract finance(
    access: AccessContext,
    q: AnalyticsQuery,
  ): Promise<FinanceFacts>;
  abstract prolongation(
    access: AccessContext,
    q: AnalyticsQuery,
  ): Promise<ProlongationFacts>;
}
