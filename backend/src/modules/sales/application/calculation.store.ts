import type {
  CalculationLine,
  CalculationTotals,
  FinancialProfile,
  RateCardTerms,
  ResourceRequest,
} from '../../finance';

/** Выбор РОП: услуга или пакет, пакет раскрывается в услуги на сервере. */
export interface CalculationPick {
  readonly serviceId?: string | null;
  readonly packageId?: string | null;
  readonly workUnitId?: string | null;
  readonly volume?: string | null;
}
export interface CalculationFields {
  readonly price?: string | null;
  readonly services: readonly CalculationPick[];
  readonly resources: readonly ResourceRequest[];
}
export interface CalculationService {
  readonly serviceId: string;
  readonly name: string;
  readonly billingType: 'MONTHLY' | 'ONE_TIME';
  readonly workUnitId: string | null;
  readonly volume: string | null;
}
export interface CalculationInputs {
  readonly price: string | null;
  readonly services: readonly CalculationService[];
  readonly resources: readonly ResourceRequest[];
}
export interface ProfileOnDate {
  readonly id: string;
  readonly profile: FinancialProfile;
}
/** Снимок зафиксированной версии: исходные параметры и итоги на момент фиксации. */
export interface CalculationSnapshot {
  readonly parameterSetId: string;
  readonly profile: FinancialProfile;
  readonly totals: CalculationTotals;
  readonly lines: readonly Omit<CalculationLine, 'scheme'>[];
  readonly calculatedAt: Date;
}
export type CalculationStatus = 'DRAFT' | 'APPROVED' | 'SUPERSEDED';
export interface CalculationRecord {
  readonly id: string;
  readonly dealId: string;
  readonly versionNo: number;
  readonly status: CalculationStatus;
  readonly version: number;
  readonly createdById: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly lockedAt: Date | null;
  readonly inputs: CalculationInputs;
  readonly snapshot: CalculationSnapshot | null;
}
export interface CalculationRole {
  readonly id: string;
  readonly name: string;
}

/** Версии расчёта — КП вида CALCULATION; снимок — economics_calculations. */
export abstract class CalculationStore {
  abstract roles(ids?: readonly string[]): Promise<CalculationRole[]>;
  abstract rates(
    directionId: string | null,
    on: Date,
  ): Promise<Map<string, RateCardTerms[]>>;
  abstract profile(on: Date): Promise<ProfileOnDate | null>;
  abstract resolveServices(
    directionId: string | null,
    picks: readonly CalculationPick[],
    before?: CalculationInputs,
  ): Promise<CalculationService[]>;
  abstract list(dealId: string): Promise<CalculationRecord[]>;
  abstract get(id: string): Promise<CalculationRecord>;
  /** Номер расчёта в сделке, как в карточке: №1, №2… (без КП). */
  abstract number(record: CalculationRecord): Promise<number>;
  abstract claim(id: string, version: number): Promise<void>;
  abstract create(
    dealId: string,
    actorId: string,
    inputs: CalculationInputs,
  ): Promise<CalculationRecord>;
  abstract replace(
    id: string,
    actorId: string,
    inputs: CalculationInputs,
  ): Promise<CalculationRecord>;
  abstract fix(
    record: CalculationRecord,
    actorId: string,
    snapshot: CalculationSnapshot,
  ): Promise<CalculationRecord>;
  abstract hasFixed(dealId: string): Promise<boolean>;
}
