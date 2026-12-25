import { Injectable } from '@nestjs/common';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { lastDayOfMonth } from '../../domain/accruals/work-calendar';
import { missingTerm, type PayrollTerm } from '../../domain/payroll-components';
import {
  INITIAL_PAYROLL_RULES,
  type PayrollRules,
} from '../../domain/payroll-rules';
import type {
  CommissionSource,
  DateRange,
  MonthCalendar,
  ParticipationInput,
  PayrollMonthInput,
  PieceWork,
  SalarySource,
} from '../../domain/production-payroll';
import { boundedSegments, segmentOn } from '../../domain/term-segments';
import { type BaseTerm, PayrollInputSources } from '../payroll-input-sources';
import {
  candidatesOn,
  commissionsOn,
  type PayrollInput,
  PayrollInputs,
} from '../payroll-inputs';
import { PayrollRulesQuery } from '../payroll-rules-query';
import { WorkCalendarStore } from '../work-calendar.service';
import {
  type AcceptedPiece,
  type CommissionRow,
  PayrollMonthSources,
  type PayrollScope,
  type SalaryRow,
} from './payroll-month-sources';

type RulesOf = (directionId: string | null) => PayrollRules;

/**
 * Собирает все источники месяца для одной чистой функции расчёта (ADR-36 п. 4). Больше расчёт
 * ничего не читает, поэтому вызывающий отвечает за единый снимок базы.
 */
@Injectable()
export class PayrollMonthInputs {
  constructor(
    private readonly inputs: PayrollInputs,
    private readonly terms: PayrollInputSources,
    private readonly sources: PayrollMonthSources,
    private readonly rules: PayrollRulesQuery,
    private readonly calendars: WorkCalendarStore,
  ) {}

  async collect(
    scope: PayrollScope,
    month: BusinessDate,
  ): Promise<PayrollMonthInput> {
    const whole = { from: month, to: lastDayOfMonth(month) };
    const directionId =
      typeof scope === 'string' ? undefined : scope.directionId;
    const salaries = await this.sources.salaries(scope, month);
    const [participations, pieces, commissions] =
      scope === 'OUTSIDE'
        ? [[], [], []]
        : await Promise.all([
            this.inputs.collect({ directionId, during: whole }),
            this.sources.pieces(directionId, month),
            this.sources.commissions(directionId, month),
          ]);
    const rulesOf = await this.monthRules(month, [
      ...salaries.map((row) => row.directionId),
      ...participations.map(({ project }) => project.directionId),
    ]);
    const baseTerms = await this.terms.baseTerms([
      ...pieces.map(({ employeeId }) => employeeId),
      ...commissions.map(({ employeeId }) => employeeId),
    ]);
    const input = {
      month,
      participations: participations.map((row) => participation(row, rulesOf)),
      pieces: await this.pieces(pieces, baseTerms),
      salaries: salaries.map((row) => salary(row, rulesOf)),
      commissions: commissions.map((row) => commission(row, baseTerms)),
    };
    return {
      ...input,
      calendar: await this.calendar(
        whole,
        participations.map(({ period }) => ({
          from: period.startsOn,
          to: period.endsOn,
        })),
      ),
      carried: await this.sources.carried(directionId, month),
      adjustments: directionId
        ? await this.sources.adjustments(directionId, month, people(input))
        : [],
    };
  }

  /** Правила месяца: по одному чтению на направление. */
  private async monthRules(
    month: BusinessDate,
    directions: readonly (string | null)[],
  ): Promise<RulesOf> {
    const ids = [...new Set(directions.flatMap((id) => id ?? []))];
    const loaded = new Map(
      await Promise.all(
        ids.map(
          async (id) =>
            [id, (await this.rules.forMonth(id, month)).rules] as const,
        ),
      ),
    );
    return (id) => loaded.get(id ?? '') ?? INITIAL_PAYROLL_RULES;
  }

  /** Календарь за все дни, на которые делятся ставки: период бывает длиннее месяца. */
  private async calendar(
    month: DateRange,
    periods: readonly DateRange[],
  ): Promise<MonthCalendar> {
    const from = periods.reduce(
      (min, range) => (range.from < min ? range.from : min),
      month.from,
    );
    const to = periods.reduce(
      (max, range) => (range.to > max ? range.to : max),
      month.to,
    );
    // Подтверждение хранится на первое число, поэтому первый месяц нужен целиком
    const [exceptions, confirmed] = await Promise.all([
      this.calendars.exceptions(from, to),
      this.calendars.confirmedMonths(`${from.slice(0, 8)}01`, to),
    ]);
    return {
      exceptions,
      confirmedMonths: new Set(confirmed.map((row) => row.month)),
    };
  }

  /** Условия приёмки: отрезок назначения на её дату, иначе закреплённые при приёмке. */
  private async pieces(
    rows: readonly AcceptedPiece[],
    baseTerms: readonly BaseTerm[],
  ): Promise<PieceWork[]> {
    const chosen = rows.map(
      ({ assignment, work, pinnedTermId }) =>
        (assignment &&
          segmentOn(
            boundedSegments(assignment, assignment.terms),
            work.acceptedOn,
          )?.paymentTermId) ??
        pinnedTermId,
    );
    const terms = new Map(
      (await this.terms.terms(chosen.flatMap((id) => id ?? []))).map((term) => [
        term.id,
        term,
      ]),
    );
    return rows.map((row, index) => {
      const { employeeId, projectId, work } = row;
      const term = terms.get(chosen[index] ?? '') ?? null;
      return {
        employeeId,
        projectId,
        work,
        term,
        missing: term ? null : missingPieceTerm(row, baseTerms),
      };
    });
  }
}

const missingPieceTerm = (
  { employeeId, directionId, assignment, work }: AcceptedPiece,
  baseTerms: readonly BaseTerm[],
) =>
  missingTerm(
    candidatesOn(
      baseTerms,
      {
        employeeId,
        directionId,
        specializationId: assignment?.specializationId ?? null,
      },
      work.acceptedOn,
    ).length,
  );

function participation(
  row: PayrollInput,
  rulesOf: RulesOf,
): ParticipationInput {
  const { assignment, recipient, project, period, rules } = row;
  return {
    assignmentId: assignment.id,
    employeeId: recipient.employeeId,
    projectId: project.id,
    period: { id: period.id, from: period.startsOn, to: period.endsOn },
    periodRules: rules,
    monthRules: rulesOf(project.directionId),
    percentChoice: row.percentChoice,
    scope: row.scope.map((item) => ({
      scopeItemId: item.scopeItemId,
      itemName: item.itemName,
      workUnitId: item.workUnitId,
      contractPlan: item.contractPlan,
      personalPlan: item.personalPlan,
      accepted: item.accepted,
    })),
    accepted: row.accepted,
    segments: row.segments.map((segment) => ({
      from: segment.from,
      to: segment.to,
      validFrom: segment.validFrom,
      term: segment.term,
      missing: segment.term ? null : missingTerm(segment.candidates.length),
      candidates: segment.candidates,
    })),
  };
}

const salary = (
  { directionId, ...row }: SalaryRow,
  rulesOf: RulesOf,
): SalarySource => ({ ...row, rules: rulesOf(directionId) });

/** Новые условия не меняют прошлую комиссию: действуют те, что были в начале периода. */
function commission(
  { directionId, ...row }: CommissionRow,
  baseTerms: readonly BaseTerm[],
): CommissionSource {
  const terms: PayrollTerm[] = commissionsOn(
    baseTerms,
    row.employeeId,
    directionId,
    row.period.from,
  );
  return { ...row, terms };
}

/** Все, кто есть в расчёте: у них показываются и общие поправки. */
const people = (
  input: Pick<
    PayrollMonthInput,
    'participations' | 'pieces' | 'salaries' | 'commissions'
  >,
): string[] => [
  ...new Set(
    [
      ...input.participations,
      ...input.pieces,
      ...input.salaries,
      ...input.commissions,
    ].map(({ employeeId }) => employeeId),
  ),
];
