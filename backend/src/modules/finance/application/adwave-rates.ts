import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import type { DatabaseClient } from '../../../platform/records';
import {
  type BusinessDate,
  addDays,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import type { AdwaveGrade } from '../domain/adwave-scheme';
import { missingValues } from '../domain/adwave-terms';
import {
  type DecimalValue,
  SCHEME_INCLUDE,
  adwaveDirection,
  presentScheme,
  presentValues,
} from './adwave-schemes.service';
import {
  TERM_INCLUDE,
  type TermRow,
  schemeOn,
} from './adwave-employee-terms.service';

import { AdwavePayrollChanges } from './adwave-payroll-changes';

/** Почему у назначения нет закреплённой ставки (стабильные коды для интерфейса). */
export type AdwaveGap =
  | 'NO_PERIOD'
  | 'NO_EMPLOYEE_TERMS'
  | 'AMBIGUOUS_TERMS'
  | 'TRANSFER_SOURCE_UNRATED'
  /** Условия на дату есть, но ставка ещё не закреплена: нужна повторная проверка */
  | 'TERMS_NOT_BOUND';

export interface AdwaveRateView {
  readonly assignmentId: string;
  readonly periodId: string;
  readonly periodStartsOn: BusinessDate;
  readonly periodEndsOn: BusinessDate;
  /** FIXED — «Условия закреплены», NEEDS_CLARIFICATION — «Требует уточнения» */
  readonly status: 'FIXED' | 'NEEDS_CLARIFICATION';
  readonly reason: AdwaveGap | null;
  /** Дата, на которую подбирались условия */
  readonly date: BusinessDate;
  readonly source: 'EMPLOYEE_TERMS' | 'TRANSFER' | null;
  readonly employeeGrade: AdwaveGrade | null;
  readonly rateGrade: AdwaveGrade | null;
  readonly employeeTermId: string | null;
  readonly originAssignmentId: string | null;
  /** Шаблон, который можно согласовать, если условий сотрудника нет */
  readonly suggestedSchemeId: string | null;
  /** Компоненты без подтверждённого значения: их нельзя считать нулём */
  readonly missing: readonly string[];
  readonly parameters: unknown;
  readonly fixedAt: string | null;
}

const ASSIGNMENT = {
  id: true,
  projectId: true,
  employeeId: true,
  projectRoleId: true,
  stage: true,
  validFrom: true,
  validTo: true,
  sharePercent: true,
  transferSourceId: true,
  projectRole: { select: { code: true } },
  project: { select: { directionId: true } },
} as const;
/** Снимок параметров в JSONB: только простые значения. */
type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
interface JsonObject {
  [key: string]: JsonValue;
}

export const loadAssignment = (db: DatabaseClient, id: string) =>
  db.projectAssignment.findUniqueOrThrow({ where: { id }, select: ASSIGNMENT });
type AssignmentRow = Awaited<ReturnType<typeof loadAssignment>>;
type PeriodRow = { id: string; startsOn: Date; endsOn: Date };

const day = utcToBusinessDate;
/** Последний день участия: valid_to назначения не входит в срок. */
const lastDay = (row: { validTo: Date | null }) =>
  row.validTo ? addDays(day(row.validTo), -1) : null;
const overlaps = (row: AssignmentRow, period: PeriodRow) =>
  row.validFrom <= period.endsOn &&
  (!row.validTo || row.validTo > period.startsOn);

const gradeOf = (value: string | null): AdwaveGrade | null =>
  value === 'JUNIOR' || value === 'MIDDLE' || value === 'SENIOR' ? value : null;

/**
 * Привязка условий AdWave к назначению (ТЗ 2.1 §4). Ставка фиксируется на назначение и
 * период один раз: повторная проверка возвращает её же. Начислений здесь нет.
 */
@Injectable()
export class AdwaveRates {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly changes: AdwavePayrollChanges,
  ) {}

  /** Направление проекта подбирает ставки AdWave. */
  async applies(directionId: string) {
    return (
      (await this.txHost.tx.direction.count({
        where: { id: directionId, adwavePay: true },
      })) > 0
    );
  }

  /**
   * Закрепить ставку во всех периодах назначения, где её ещё нет. Вызывается в транзакции
   * подтверждения, замены и передачи. Неполные условия назначение не блокируют.
   */
  async bind(assignmentId: string, actorId: string | null) {
    const db = this.txHost.tx;
    const row = await db.projectAssignment.findUnique({
      where: { id: assignmentId },
      select: ASSIGNMENT,
    });
    if (!row?.projectId || !row.project || row.stage !== 'CONFIRMED') return [];
    if (!(await this.applies(row.project.directionId))) return [];
    const result: AdwaveRateView[] = [];
    for (const period of await this.periods(db, row))
      result.push(await this.resolve(db, row, period, actorId));
    return result;
  }

  /**
   * Новый период (продление): ставки назначений, которые в нём действуют, подбираются по
   * условиям на дату начала периода. Прежние периоды не меняются.
   */
  async bindPeriod(periodId: string, actorId: string | null) {
    const db = this.txHost.tx;
    const period = await db.projectPeriod.findUniqueOrThrow({
      where: { id: periodId },
      select: {
        projectId: true,
        startsOn: true,
        endsOn: true,
        project: { select: { directionId: true } },
      },
    });
    if (!(await this.applies(period.project.directionId))) return;
    const rows = await db.projectAssignment.findMany({
      where: {
        projectId: period.projectId,
        stage: 'CONFIRMED',
        validFrom: { lte: period.endsOn },
        OR: [{ validTo: null }, { validTo: { gt: period.startsOn } }],
      },
      select: { id: true },
      orderBy: [{ validFrom: 'asc' }, { id: 'asc' }],
    });
    for (const row of rows) await this.bind(row.id, actorId);
  }

  /** Повторная проверка по запросу пользователя с правом на условия. */
  async check(access: AccessContext, assignmentId: string) {
    return this.txHost.withTransaction(async () => {
      const row = await this.readable(
        access,
        assignmentId,
        P.COMPENSATION_WRITE,
      );
      await this.changes.lock(row.project?.directionId ?? '');
      await this.txHost.tx
        .$queryRaw`SELECT 1 FROM project_assignments WHERE id = ${row.id}::uuid FOR UPDATE`;
      const before = await this.state(row.id);
      const views = await this.bind(row.id, access.userId);
      const after = await this.state(row.id);
      if (after.length !== before.length)
        await this.audit.recordChange({
          entityType: 'AdwaveAssignmentRate',
          entityId: row.id,
          before: { periods: before },
          after: { periods: after },
          reason: 'Повторная проверка условий AdWave',
        });
      await this.changes.detect(row.project?.directionId ?? '', {
        type: 'RATE',
        id: row.id,
        projectId: row.projectId ?? undefined,
      });
      return views;
    });
  }

  /** Состояние ставок назначения без изменений: что закреплено и чего не хватает. */
  async view(access: AccessContext, assignmentId: string) {
    const row = await this.readable(access, assignmentId, P.COMPENSATION_READ);
    const db = this.txHost.tx;
    const result: AdwaveRateView[] = [];
    for (const period of await this.periods(db, row))
      result.push(await this.diagnose(db, row, period));
    return result;
  }

  /** Ставки всей команды проекта: для финансовой части карточки. */
  async forProject(access: AccessContext, projectId: string) {
    const project = await this.project(access, projectId, P.COMPENSATION_READ);
    const db = this.txHost.tx;
    const rows = await db.projectAssignment.findMany({
      where: { projectId: project.id, stage: 'CONFIRMED' },
      select: ASSIGNMENT,
      orderBy: [{ validFrom: 'asc' }, { id: 'asc' }],
    });
    const periods = await this.projectPeriods(db, project.id);
    const result: AdwaveRateView[] = [];
    for (const row of rows) {
      const own = periods.filter((p) => overlaps(row, p));
      if (!own.length) result.push(this.noPeriod(row));
      for (const period of own)
        result.push(await this.diagnose(db, row, period));
    }
    return result;
  }

  /** Назначения AdWave, которым нужно уточнение: фильтр «Требует уточнения». */
  async issues(
    access: AccessContext,
    filter: PageRequest & { projectId?: string; employeeId?: string },
  ) {
    const db = this.txHost.tx;
    const direction = await adwaveDirection(db);
    if (!access.allows(P.COMPENSATION_READ, direction.id, {}))
      throw new DomainError('FORBIDDEN');
    const rows = await db.projectAssignment.findMany({
      where: {
        stage: 'CONFIRMED',
        projectId: filter.projectId ?? { not: null },
        employeeId: filter.employeeId,
        project: { directionId: direction.id },
      },
      select: ASSIGNMENT,
      orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
    });
    const found: AdwaveRateView[] = [];
    const cache = new Map<string, PeriodRow[]>();
    for (const row of rows) {
      const projectId = row.projectId ?? '';
      const periods =
        cache.get(projectId) ?? (await this.projectPeriods(db, projectId));
      cache.set(projectId, periods);
      const own = periods.filter((p) => overlaps(row, p));
      if (!own.length) found.push(this.noPeriod(row));
      for (const period of own) {
        const view = await this.diagnose(db, row, period);
        if (view.status !== 'FIXED' || view.missing.length) found.push(view);
      }
    }
    const { skip, take } = pageWindow(filter);
    return toPage(found.slice(skip, skip + take), found.length, filter);
  }

  /**
   * Исходные данные для расчёта периода (этап 2.2): срок, признаки проекта, назначения,
   * закреплённые параметры и пропуски. Итоговых сумм зарплаты здесь нет.
   */
  async calculationInput(access: AccessContext, periodId: string) {
    const db = this.txHost.tx;
    const period = await db.projectPeriod.findUnique({
      where: { id: periodId },
      select: {
        id: true,
        projectId: true,
        seqNo: true,
        startsOn: true,
        endsOn: true,
        previousPeriodId: true,
        contractVersionId: true,
        status: true,
        prolongationResult: true,
        adwaveFacts: true,
      },
    });
    if (!period) throw new DomainError('NOT_FOUND');
    const project = await this.project(
      access,
      period.projectId,
      P.COMPENSATION_READ,
    );
    const rows = await db.projectAssignment.findMany({
      where: {
        projectId: project.id,
        stage: 'CONFIRMED',
        validFrom: { lte: period.endsOn },
        OR: [{ validTo: null }, { validTo: { gt: period.startsOn } }],
      },
      select: ASSIGNMENT,
      orderBy: [{ projectRoleId: 'asc' }, { validFrom: 'asc' }],
    });
    const assignments = [];
    const gaps: {
      assignmentId: string | null;
      reason: string;
      fields: string[];
    }[] = [];
    for (const row of rows) {
      const rate = await this.diagnose(db, row, period);
      assignments.push({
        id: row.id,
        employeeId: row.employeeId,
        projectRoleId: row.projectRoleId,
        roleCode: row.projectRole.code,
        validFrom: day(row.validFrom),
        validTo: lastDay(row),
        sharePercent: row.sharePercent.toFixed(4),
        transferSourceId: row.transferSourceId,
        rate,
      });
      if (rate.status !== 'FIXED' || rate.missing.length)
        gaps.push({
          assignmentId: row.id,
          reason: rate.reason ?? 'VALUES_NEED_CLARIFICATION',
          fields: [...rate.missing],
        });
    }
    const facts = period.adwaveFacts;
    if (!facts)
      gaps.push({
        assignmentId: null,
        reason: 'PERIOD_FACTS_MISSING',
        fields: [],
      });
    else {
      const fields = (
        [
          'serviceId',
          'projectAmount',
          'contractFixedAmount',
          'kpiAmount',
        ] as const
      ).filter((field) => facts[field] == null);
      if (fields.length)
        gaps.push({
          assignmentId: null,
          reason: 'PERIOD_FACTS_INCOMPLETE',
          fields,
        });
    }
    const money = (v: DecimalValue | null) => v?.toFixed(2) ?? null;
    return {
      period: {
        id: period.id,
        projectId: project.id,
        clientId: project.clientId,
        directionId: project.directionId,
        contractVersionId: period.contractVersionId,
        previousPeriodId: period.previousPeriodId,
        seqNo: period.seqNo,
        startsOn: day(period.startsOn),
        endsOn: day(period.endsOn),
        status: period.status,
        prolongationResult: period.prolongationResult,
      },
      facts: facts && {
        serviceId: facts.serviceId,
        isTemporary: facts.isTemporary,
        projectAmount: money(facts.projectAmount),
        contractFixedAmount: money(facts.contractFixedAmount),
        kpiAmount: money(facts.kpiAmount),
        isRefund: facts.isRefund,
        terminatedOn: facts.terminatedOn && day(facts.terminatedOn),
        churnReason: facts.churnReason,
        suspendedOn: facts.suspendedOn && day(facts.suspendedOn),
        suspensionPrice: money(facts.suspensionPrice),
      },
      assignments,
      gaps,
    };
  }

  // ─── подбор ────────────────────────────────────────────────────────────────

  private async resolve(
    db: DatabaseClient,
    row: AssignmentRow,
    period: PeriodRow,
    actorId: string | null,
  ): Promise<AdwaveRateView> {
    const found = await this.diagnose(db, row, period);
    if (found.status === 'FIXED' && found.fixedAt) return found;
    const date = found.date;
    if (row.transferSourceId) {
      const origin = await this.origin(db, row, period);
      if (origin.id !== row.id) {
        // Цепочка восстанавливается по ID: сначала исходное назначение, потом копия ставки
        await this.resolve(db, origin, period, actorId);
        const source = await db.adwaveAssignmentRate.findUnique({
          where: {
            assignmentId_periodId: {
              assignmentId: origin.id,
              periodId: period.id,
            },
          },
        });
        if (!source) return found;
        const own = await this.terms(db, row, date);
        await db.adwaveAssignmentRate.create({
          data: {
            assignmentId: row.id,
            projectId: source.projectId,
            periodId: period.id,
            employeeId: row.employeeId,
            projectRoleId: row.projectRoleId,
            validFrom: row.validFrom,
            validTo: row.validTo,
            sharePercent: row.sharePercent,
            employeeGrade: own.length === 1 ? (own[0]?.grade ?? null) : null,
            rateGrade: source.rateGrade,
            source: 'TRANSFER',
            employeeTermId: source.employeeTermId,
            originAssignmentId: origin.id,
            parameters: source.parameters ?? {},
            fixedById: actorId,
          },
        });
        return this.diagnose(db, row, period);
      }
    }
    const terms = await this.terms(db, row, date);
    const term = terms.length === 1 ? terms[0] : null;
    if (!term) return found;
    const scheme = term.schemeId
      ? await db.adwavePayScheme.findUnique({
          where: { id: term.schemeId },
          include: SCHEME_INCLUDE,
        })
      : null;
    await db.adwaveAssignmentRate.create({
      data: {
        assignmentId: row.id,
        projectId: row.projectId ?? '',
        periodId: period.id,
        employeeId: row.employeeId,
        projectRoleId: row.projectRoleId,
        validFrom: row.validFrom,
        validTo: row.validTo,
        sharePercent: row.sharePercent,
        employeeGrade: term.grade,
        rateGrade: term.grade,
        source: 'EMPLOYEE_TERMS',
        employeeTermId: term.id,
        parameters: parametersOf(term, scheme ? presentScheme(scheme) : null),
        fixedById: actorId,
      },
    });
    return this.diagnose(db, row, period);
  }

  private async diagnose(
    db: DatabaseClient,
    row: AssignmentRow,
    period: PeriodRow,
  ): Promise<AdwaveRateView> {
    const from =
      row.validFrom > period.startsOn ? row.validFrom : period.startsOn;
    const date = day(from);
    const base = {
      assignmentId: row.id,
      periodId: period.id,
      periodStartsOn: day(period.startsOn),
      periodEndsOn: day(period.endsOn),
      date,
    };
    const rate = await db.adwaveAssignmentRate.findUnique({
      where: {
        assignmentId_periodId: { assignmentId: row.id, periodId: period.id },
      },
    });
    if (rate) {
      const params = rate.parameters as {
        components?: { code: string; state: string }[];
      };
      return {
        ...base,
        status: 'FIXED',
        reason: null,
        source: rate.source,
        employeeGrade: rate.employeeGrade,
        rateGrade: rate.rateGrade,
        employeeTermId: rate.employeeTermId,
        originAssignmentId: rate.originAssignmentId,
        suggestedSchemeId: null,
        missing: (params.components ?? [])
          .filter((c) => c.state === 'NEEDS_CLARIFICATION')
          .map((c) => c.code),
        parameters: rate.parameters,
        fixedAt: rate.fixedAt.toISOString(),
      };
    }
    const empty = {
      ...base,
      status: 'NEEDS_CLARIFICATION' as const,
      source: null,
      rateGrade: null,
      employeeTermId: null,
      originAssignmentId: null,
      missing: [],
      parameters: null,
      fixedAt: null,
    };
    const terms = await this.terms(db, row, date);
    const employeeGrade = terms.length === 1 ? (terms[0]?.grade ?? null) : null;
    if (row.transferSourceId) {
      const origin = await this.origin(db, row, period);
      if (origin.id !== row.id)
        return {
          ...empty,
          reason: 'TRANSFER_SOURCE_UNRATED',
          employeeGrade,
          originAssignmentId: origin.id,
          suggestedSchemeId: null,
        };
    }
    if (terms.length > 1)
      return {
        ...empty,
        reason: 'AMBIGUOUS_TERMS',
        employeeGrade,
        suggestedSchemeId: null,
      };
    if (terms.length === 1)
      return {
        ...empty,
        reason: 'TERMS_NOT_BOUND',
        employeeGrade,
        employeeTermId: terms[0]?.id ?? null,
        suggestedSchemeId: null,
      };
    const directionId = row.project?.directionId ?? '';
    const grade = await this.knownGrade(db, row);
    const scheme =
      row.projectRole.code === 'TARGETOLOGIST' && !grade
        ? null
        : await schemeOn(
            db,
            directionId,
            row.projectRoleId,
            row.projectRole.code === 'TARGETOLOGIST' ? grade : null,
            date,
          );
    return {
      ...empty,
      reason: 'NO_EMPLOYEE_TERMS',
      employeeGrade: grade,
      suggestedSchemeId: scheme?.id ?? null,
    };
  }

  /** Исходное назначение цепочки передач в пределах периода. */
  private async origin(
    db: DatabaseClient,
    row: AssignmentRow,
    period: PeriodRow,
  ) {
    let current = row;
    for (let i = 0; i < 100 && current.transferSourceId; i++) {
      const source = await db.projectAssignment.findUnique({
        where: { id: current.transferSourceId },
        select: ASSIGNMENT,
      });
      if (!source || !overlaps(source, period)) break;
      current = source;
    }
    return current;
  }

  private terms(db: DatabaseClient, row: AssignmentRow, date: BusinessDate) {
    const at = businessDateToUtc(date);
    return db.adwaveEmployeeTerm.findMany({
      where: {
        employeeId: row.employeeId,
        projectRoleId: row.projectRoleId,
        directionId: row.project?.directionId,
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      include: TERM_INCLUDE,
    });
  }

  /** Последний известный грейд сотрудника по условиям роли, иначе — из специализации. */
  private async knownGrade(db: DatabaseClient, row: AssignmentRow) {
    const last = await db.adwaveEmployeeTerm.findFirst({
      where: { employeeId: row.employeeId, projectRoleId: row.projectRoleId },
      orderBy: { validFrom: 'desc' },
      select: { grade: true },
    });
    if (last?.grade) return last.grade;
    const spec = await db.employeeSpecialization.findFirst({
      where: {
        employeeId: row.employeeId,
        specialization: { projectRoles: { some: { id: row.projectRoleId } } },
      },
      select: { level: true },
    });
    return gradeOf(spec?.level ?? null);
  }

  private noPeriod(row: AssignmentRow): AdwaveRateView {
    const date = day(row.validFrom);
    return {
      assignmentId: row.id,
      periodId: '',
      periodStartsOn: date,
      periodEndsOn: date,
      status: 'NEEDS_CLARIFICATION',
      reason: 'NO_PERIOD',
      date,
      source: null,
      employeeGrade: null,
      rateGrade: null,
      employeeTermId: null,
      originAssignmentId: null,
      suggestedSchemeId: null,
      missing: [],
      parameters: null,
      fixedAt: null,
    };
  }

  private async state(assignmentId: string) {
    return (
      await this.txHost.tx.adwaveAssignmentRate.findMany({
        where: { assignmentId },
        select: { periodId: true, employeeTermId: true, source: true },
        orderBy: { periodId: 'asc' },
      })
    ).map((r) => ({ ...r }));
  }

  private periods(db: DatabaseClient, row: AssignmentRow) {
    return db.projectPeriod.findMany({
      where: {
        projectId: row.projectId ?? undefined,
        startsOn: row.validTo ? { lt: row.validTo } : undefined,
        endsOn: { gte: row.validFrom },
      },
      select: { id: true, startsOn: true, endsOn: true },
      orderBy: { seqNo: 'asc' },
    });
  }

  private projectPeriods(db: DatabaseClient, projectId: string) {
    return db.projectPeriod.findMany({
      where: { projectId },
      select: { id: true, startsOn: true, endsOn: true },
      orderBy: { seqNo: 'asc' },
    });
  }

  private async project(
    access: AccessContext,
    id: string,
    permission: typeof P.COMPENSATION_READ | typeof P.COMPENSATION_WRITE,
  ) {
    const project = await this.txHost.tx.project.findUnique({
      where: { id },
      select: { id: true, clientId: true, directionId: true },
    });
    if (!project || !access.allows(permission, project.directionId, {}))
      throw new DomainError('NOT_FOUND');
    if (!(await this.applies(project.directionId)))
      throw new DomainError('NOT_FOUND');
    return project;
  }

  private async readable(
    access: AccessContext,
    assignmentId: string,
    permission: typeof P.COMPENSATION_READ | typeof P.COMPENSATION_WRITE,
  ) {
    const row = await this.txHost.tx.projectAssignment.findUnique({
      where: { id: assignmentId },
      select: ASSIGNMENT,
    });
    if (!row?.projectId || row.stage !== 'CONFIRMED')
      throw new DomainError('NOT_FOUND');
    await this.project(access, row.projectId, permission);
    return row;
  }
}

/** Снимок применённых параметров: значения условий сотрудника и шкалы шаблона. */
function parametersOf(
  term: TermRow,
  scheme: ReturnType<typeof presentScheme> | null,
): JsonObject {
  const components = term.values.map((v) => ({
    code: v.code,
    state: v.state,
    serviceId: v.serviceId,
    overridden: v.overridden,
    ...presentValues(v),
  }));
  return {
    termId: term.id,
    termVersion: term.version,
    termValidFrom: day(term.validFrom),
    schemeId: term.schemeId,
    grade: term.grade,
    bonusStep: scheme?.bonusStep ?? null,
    components,
    tiers: scheme?.tiers ?? [],
    missing: missingValues(components.map((c) => ({ ...c, state: c.state }))),
  };
}
