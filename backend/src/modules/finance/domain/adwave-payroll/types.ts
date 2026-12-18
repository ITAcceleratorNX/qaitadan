import type { BusinessDate } from '../../../../platform/time/business-date';
import type { AdwaveGrade, AdwaveRole, Tier } from '../adwave-scheme';

/**
 * Расчёт зарплаты AdWave (ТЗ 2.2). Домен не знает о базе: на вход — периоды, назначения,
 * закреплённые ставки, оценки и поправки, на выход — компоненты, части и свод с причинами.
 * Один набор входных данных, дата расчёта и версия правил дают один результат.
 */
export const PAYROLL_RULES_VERSION = 'adwave-2.2.0';

/** Состояние клиента в периоде: работает, ушёл не по вине команды, ушёл по вине команды. */
export type ChurnState = 'ACTIVE' | 'NOT_OUR_FAULT' | 'OUR_FAULT';

/** Правила, которые ТЗ просит подтвердить до рабочего запуска. Для сверки — значения по умолчанию. */
export interface PayRules {
  /** WEEKDAYS — пн–пт без праздников (режим сверки); PRODUCTION — производственный календарь. */
  readonly calendar: 'WEEKDAYS' | 'PRODUCTION';
  /** Качество тимлида при работающем клиенте без явного решения — 100 % максимума. */
  readonly teamLeadAutoQuality: boolean;
  /** При уходе по вине команды фиксированная часть и бонус за N-й период сохраняются. */
  readonly ourFaultKeepsFixed: boolean;
}

export const RECONCILIATION_RULES: PayRules = {
  calendar: 'WEEKDAYS',
  teamLeadAutoQuality: false,
  ourFaultKeepsFixed: true,
};

export interface RateValue {
  readonly state: 'SET' | 'NOT_APPLICABLE' | 'NEEDS_CLARIFICATION';
  readonly amount?: string | null;
  readonly percent?: string | null;
  readonly serviceId?: string | null;
}

/** Закреплённая ставка назначения на период (2.1): компоненты, шкала качества, шаг бонуса. */
export interface RateTerms {
  readonly roleCode: AdwaveRole;
  /** Грейд ставки; при передаче — исходный, а не личный грейд получателя. */
  readonly grade: AdwaveGrade | null;
  readonly components: Readonly<Record<string, RateValue | undefined>>;
  readonly qualityTiers: readonly Tier[];
  readonly bonusStep: number | null;
}

export interface PeriodFacts {
  readonly periodId: string;
  readonly projectId: string;
  readonly clientId: string;
  /** Даты договорного периода включительно */
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  readonly serviceId: string | null;
  /** Услуга «Таргет + ТикТок»; null — услуга периода не указана */
  readonly isTiktok: boolean | null;
  readonly projectAmount: string | null;
  readonly kpiAmount: string | null;
  readonly isTemporary: boolean;
  readonly churn: ChurnState;
  readonly isRefund: boolean;
  readonly terminatedOn: BusinessDate | null;
  readonly suspendedOn: BusinessDate | null;
  /** Номер периода клиента по цепочке ID клиента; null — последовательность неоднозначна. */
  readonly clientPeriodNo: number | null;
}

/** Оценка участника за период: пять баллов 0–3 (null — не заполнен) и решение о бонусе. */
export interface QualityDecision {
  readonly scores: readonly (number | null)[] | null;
  /** null — решения нет; false — явный запрет */
  readonly bonus: boolean | null;
}

/** Пропуск, из-за которого сумма не может считаться окончательной. */
export type IssueCode =
  | 'PERIOD_DATES_INVALID'
  | 'PROJECT_AMOUNT_MISSING'
  | 'SERVICE_MISSING'
  | 'RATE_MISSING'
  | 'QUALITY_DECISION_MISSING'
  | 'QUALITY_INCOMPLETE'
  | 'QUALITY_SCALE_MISSING'
  | 'CLIENT_PERIOD_AMBIGUOUS'
  | 'SHARE_EXCEEDED'
  | 'CALENDAR_ZERO_DAYS'
  | 'TERMINATION_RULE_MISSING'
  | 'SALARY_SCALE_MISSING';

export interface Issue {
  readonly code: IssueCode;
  /** Компонент или поле, которого не хватает */
  readonly field?: string;
}

/** Почему компонент равен нулю: каждый ноль в расшифровке объяснён. */
export type ZeroReason =
  | 'PERIOD_NOT_STARTED'
  | 'PROJECT_AMOUNT_ZERO'
  | 'NOT_APPLICABLE'
  | 'SERVICE_NOT_TIKTOK'
  | 'CHURN_OUR_FAULT'
  | 'TEMPORARY_PROJECT'
  | 'BONUS_DENIED'
  | 'NO_KPI_BASE'
  | 'NOT_BONUS_PERIOD'
  | 'NO_PROJECTS';

/**
 * Компонент полного периода: условие (ветка правил), исходное значение, коэффициент и
 * результат. amount = null — значение неизвестно (см. issue), а не ноль.
 */
export interface ComponentLine {
  readonly code: string;
  readonly condition: string;
  readonly base: string | null;
  readonly coefficient: string;
  readonly amount: string | null;
  readonly zeroReason?: ZeroReason;
  readonly issue?: IssueCode;
  /** Баллы качества, номер периода клиента и т. п. */
  readonly details?: Readonly<Record<string, number | string | boolean | null>>;
}
