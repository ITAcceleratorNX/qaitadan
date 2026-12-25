import { Injectable } from '@nestjs/common';
import {
  type BusinessDate,
  addDays,
  firstDayOfMonth,
} from '../../../platform/time/business-date';
import { closestTerms } from '../domain/closest-terms';
import {
  effectiveChoice,
  type PercentChoice,
  type PercentVolume,
} from '../domain/pay-percent';
import {
  assignmentComponents,
  overallReadiness,
  type PayrollComponent,
  type PayrollReadinessCode,
  type PayrollTerm,
  salaryComponent,
} from '../domain/payroll-components';
import type {
  ManualPercentNextPeriod,
  PayrollRules,
} from '../domain/payroll-rules';
import {
  boundedSegments,
  type BoundedSegment,
  segmentsWithin,
} from '../domain/term-segments';
import {
  type AcceptedResult,
  type BaseTerm,
  type ParticipationSource,
  type PayrollInputFilter,
  PayrollInputSources,
  type ScopeVolume,
  type StoredChoice,
} from './payroll-input-sources';
import {
  type MonthPayrollRules,
  PayrollRulesQuery,
} from './payroll-rules-query';

/** Отрезок условий внутри договорного периода и готовность его составляющих. */
export interface PayrollSegment {
  readonly id: string | null;
  /** Начало отрезка условий; `from` — его первый день в этом периоде. */
  readonly validFrom: BusinessDate;
  readonly from: BusinessDate;
  /** Последний день отрезка в этом периоде. */
  readonly to: BusinessDate;
  readonly term: PayrollTerm | null;
  /** Подходящие условия сотрудника, когда в назначении ничего не выбрано. */
  readonly candidates: readonly string[];
  readonly components: readonly PayrollComponent[];
  /** Принятые работы — основание сдельной строки; у других схем список пуст. */
  readonly results: readonly AcceptedResult[];
}
export interface PayrollInput extends Omit<ParticipationSource, 'terms'> {
  /** Версия правил зарплаты; null — действуют начальные. */
  readonly rulesVersionId: string | null;
  /** Правила месяца, в котором начался период. */
  readonly rules: PayrollRules;
  /** Все работы, принятые по назначению за период. */
  readonly accepted: readonly AcceptedResult[];
  readonly scope: readonly ScopeVolume[];
  readonly percentChoice: PercentChoice | null;
  readonly segments: readonly PayrollSegment[];
  readonly readiness: PayrollReadinessCode;
}

interface Loaded {
  readonly scope: readonly ScopeVolume[];
  readonly results: readonly AcceptedResult[];
  readonly choices: readonly StoredChoice[];
  readonly baseTerms: readonly BaseTerm[];
  readonly terms: ReadonlyMap<string, PayrollTerm>;
}

export const activeOn =
  (date: BusinessDate) => (row: Pick<BaseTerm, 'validFrom' | 'validTo'>) =>
    row.validFrom <= date && (row.validTo === null || row.validTo >= date);

/** Условие с окладом: на дату у сотрудника не больше одного (база это проверяет). */
export const salaryOn = (
  terms: readonly BaseTerm[],
  employeeId: string,
  date: BusinessDate,
) =>
  terms.find(
    (row) =>
      row.employeeId === employeeId &&
      ['FIXED', 'FIXED_PLUS_PER_PROJECT'].includes(row.term.scheme) &&
      activeOn(date)(row),
  )?.term ?? null;

/** Условия комиссии на дату: для своего направления точнее общих, несколько — выбор не сделан. */
export function commissionsOn(
  terms: readonly BaseTerm[],
  employeeId: string,
  directionId: string,
  date: BusinessDate,
): PayrollTerm[] {
  const own = terms
    .filter(
      (row) =>
        row.employeeId === employeeId &&
        row.term.scheme === 'COMMISSION' &&
        activeOn(date)(row),
    )
    // Комиссия — за сделку: специализация в условиях её не ограничивает
    .map((row) => ({ ...row, specializationId: null }));
  return closestTerms(own, { specializationId: null, directionId }).map(
    ({ term }) => term,
  );
}

/** Условия сотрудника, которые подходят назначению на дату, но в нём не выбраны. */
export function candidatesOn(
  terms: readonly BaseTerm[],
  target: {
    readonly employeeId: string;
    readonly specializationId: string | null;
    readonly directionId: string;
  },
  date: BusinessDate,
): string[] {
  const suitable = terms.filter(
    (row) =>
      row.employeeId === target.employeeId &&
      row.term.scheme !== 'COMMISSION' &&
      activeOn(date)(row),
  );
  return closestTerms(suitable, target).map(({ term }) => term.id);
}

/**
 * Входные данные расчёта Production (ТЗ 3.1 §6): кто, на каких условиях и с каким объёмом
 * участвует в договорном периоде. Сумм к выплате здесь нет: их считает этап 3.2.
 */
@Injectable()
export class PayrollInputs {
  constructor(
    private readonly sources: PayrollInputSources,
    private readonly rules: PayrollRulesQuery,
  ) {}

  /** Права проверяет вызывающий. */
  async collect(filter: PayrollInputFilter): Promise<PayrollInput[]> {
    const rows = await this.sources.participations(filter);
    if (!rows.length) return [];
    const [data, rules] = await Promise.all([
      this.load(rows),
      this.months(rows),
    ]);
    return rows.map((row) => assemble(row, data, rules(row)));
  }

  private async load(rows: readonly ParticipationSource[]): Promise<Loaded> {
    const assignments = rows.map(({ assignment }) => assignment.id);
    const periods = rows.map(({ period }) => period.id);
    const pinned = rows.flatMap((row) =>
      row.terms.flatMap(({ paymentTermId }) => paymentTermId ?? []),
    );
    const [scope, results, choices, baseTerms, terms] = await Promise.all([
      this.sources.volumes(assignments, periods),
      this.sources.results(assignments, periods),
      this.sources.choices(assignments),
      this.sources.baseTerms(rows.map((row) => row.recipient.employeeId)),
      this.sources.terms(pinned),
    ]);
    return {
      scope,
      results,
      choices,
      baseTerms,
      terms: new Map(terms.map((term) => [term.id, term])),
    };
  }

  /** Правила месяца, в котором начался период: по одному чтению на направление и месяц. */
  private async months(rows: readonly ParticipationSource[]) {
    const keyOf = ({ project, period }: ParticipationSource) =>
      `${project.directionId}:${firstDayOfMonth(period.startsOn)}`;
    const unique = new Map(rows.map((row) => [keyOf(row), row]));
    const loaded = new Map(
      await Promise.all(
        [...unique].map(
          async ([key, { project, period }]) =>
            [
              key,
              await this.rules.forMonth(
                project.directionId,
                firstDayOfMonth(period.startsOn),
              ),
            ] as const,
        ),
      ),
    );
    return (row: ParticipationSource) => {
      const month = loaded.get(keyOf(row));
      if (!month) throw new Error('Payroll rules are not loaded');
      return month;
    };
  }
}

function assemble(
  { terms, ...row }: ParticipationSource,
  data: Loaded,
  { versionId, rules }: MonthPayrollRules,
): PayrollInput {
  const own = (item: { assignmentId: string; periodId: string }) =>
    item.assignmentId === row.assignment.id && item.periodId === row.period.id;
  const scope = data.scope.filter(own);
  const accepted = data.results.filter(own);
  const percentChoice = choiceOf(
    row,
    data.choices,
    rules.manualPercentNextPeriod,
  );
  const segments = segmentsWithin(
    boundedSegments(row.assignment, terms),
    row.period.startsOn,
    row.period.endsOn,
  ).map((segment) =>
    present(row, segment, data, {
      choice: percentChoice,
      volumes: scope,
      results: accepted,
    }),
  );
  return {
    ...row,
    rulesVersionId: versionId,
    rules,
    accepted,
    scope,
    percentChoice,
    segments,
    // Оклад — у сотрудника, а не у назначения: участие помечают только ставка и сдельная часть
    readiness: overallReadiness(
      segments.flatMap(({ components }) =>
        components.filter(({ component }) => component !== 'SALARY'),
      ),
    ),
  };
}

function present(
  {
    assignment,
    period,
    project,
    recipient,
  }: Omit<ParticipationSource, 'terms'>,
  segment: BoundedSegment,
  data: Loaded,
  pay: {
    readonly choice: PercentChoice | null;
    readonly volumes: readonly PercentVolume[];
    readonly results: readonly AcceptedResult[];
  },
): PayrollSegment {
  const last = segment.validTo ? addDays(segment.validTo, -1) : period.endsOn;
  const from =
    segment.validFrom > period.startsOn ? segment.validFrom : period.startsOn;
  const to = last < period.endsOn ? last : period.endsOn;
  const term =
    (segment.paymentTermId && data.terms.get(segment.paymentTermId)) || null;
  const results =
    term?.scheme === 'PER_UNIT'
      ? pay.results.filter(
          ({ acceptedOn }) =>
            acceptedOn >= segment.validFrom &&
            (segment.validTo === null || acceptedOn < segment.validTo),
        )
      : [];
  const candidates = term
    ? []
    : candidatesOn(
        data.baseTerms,
        {
          employeeId: recipient.employeeId,
          specializationId: assignment.specializationId,
          directionId: project.directionId,
        },
        from,
      );
  return {
    id: segment.id,
    validFrom: segment.validFrom,
    candidates,
    from,
    to,
    term,
    components: [
      // Сумма оклада — отдельной строкой сотрудника, здесь только ссылка на неё
      {
        ...salaryComponent(
          salaryOn(data.baseTerms, recipient.employeeId, from),
        ),
        amount: null,
      },
      ...assignmentComponents({
        ...pay,
        term,
        results,
        candidates: candidates.length,
      }),
    ],
    results,
  };
}

function choiceOf(
  { assignment, period }: Omit<ParticipationSource, 'terms'>,
  choices: readonly StoredChoice[],
  nextPeriod: ManualPercentNextPeriod,
): PercentChoice | null {
  const own = choices.filter((row) => row.assignmentId === assignment.id);
  const current = own.find((row) => row.periodId === period.id) ?? null;
  const previous =
    own
      .filter((row) => row.periodStartsOn < period.startsOn)
      .sort((a, b) => (a.periodStartsOn < b.periodStartsOn ? 1 : -1))[0] ??
    null;
  const choice = effectiveChoice(current, previous, nextPeriod);
  if (!choice) return null;
  const { id, versionNo, source, percent, reason } = choice;
  return { id, versionNo, source, percent, reason };
}
