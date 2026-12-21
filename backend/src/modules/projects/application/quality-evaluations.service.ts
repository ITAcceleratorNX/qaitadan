import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  addDays,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  AdwavePayrollStaleness,
  AdwaveRates,
  QUALITY_CRITERIA_FIELDS,
  monthsBetween,
  qualityPercent,
  qualityScore,
} from '../../finance';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';

export type QualityField = (typeof QUALITY_CRITERIA_FIELDS)[number];

export interface QualityFields {
  readonly employeeId: string;
  readonly projectRoleId: string;
  readonly scores: Readonly<Record<QualityField, number | null>>;
  /** null — решения нет, false — явный запрет бонуса */
  readonly bonusDecision: boolean | null;
  readonly comment?: string | null;
  /** version из ответа; 0 — оценки ещё нет */
  readonly version: number;
}

const day = utcToBusinessDate;

/**
 * Оценка качества AdWave (ТЗ 2.2 §4): пять критериев 0–3 и решение «Начислять бонус» для
 * участника периода. Ключ — период, сотрудник и роль: отрезки одного назначения делят одну
 * оценку, баллы предыдущего исполнителя не переносятся. Денежного результата здесь нет.
 */
@Injectable()
export class QualityEvaluationsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly rates: AdwaveRates,
    private readonly staleness: AdwavePayrollStaleness,
    private readonly audit: AuditWriter,
  ) {}

  async list(access: AccessContext, periodId: string) {
    const period = await this.projects.period(
      access,
      periodId,
      P.PROJECT_QUALITY_READ,
    );
    await this.assertAdwave(period.projectId);
    const db = this.txHost.tx;
    const [members, evaluations, tiers] = await Promise.all([
      this.members(period.projectId, period.startsOn, period.endsOn),
      db.adwaveQualityEvaluation.findMany({ where: { periodId } }),
      this.staleness.qualityTiers(periodId),
    ]);
    const byKey = new Map(
      evaluations.map((e) => [`${e.employeeId}/${e.projectRoleId}`, e]),
    );
    return groupMembers(members).map((member) => {
      const evaluation = byKey.get(
        `${member.employeeId}/${member.projectRoleId}`,
      );
      const scores = evaluation ? scoresOf(evaluation) : null;
      const total = scores ? qualityScore(Object.values(scores)) : null;
      const scale = member.assignmentIds
        .map((id) => tiers.get(id))
        .find((t) => t?.length);
      return {
        ...member,
        evaluation: evaluation && {
          id: evaluation.id,
          version: evaluation.version,
          scores,
          total,
          bonusDecision: evaluation.bonusDecision,
          comment: evaluation.comment,
          updatedAt: evaluation.updatedAt.toISOString(),
        },
        sharePercent: percentOf(total, scale),
      };
    });
  }

  async save(access: AccessContext, periodId: string, fields: QualityFields) {
    const ref = await this.projects.period(
      access,
      periodId,
      P.PROJECT_QUALITY_WRITE,
    );
    return this.locks.withProject(
      access,
      ref.projectId,
      P.PROJECT_QUALITY_WRITE,
      undefined,
      async (project) => {
        await this.assertAdwave(project.id);
        const period = await this.projects.period(
          access,
          periodId,
          P.PROJECT_QUALITY_WRITE,
        );
        for (const [field, score] of Object.entries(fields.scores))
          if (
            score != null &&
            !(Number.isInteger(score) && score >= 0 && score <= 3)
          )
            throw new DomainError('ADWAVE_QUALITY_INVALID', { field });
        const members = await this.members(
          project.id,
          period.startsOn,
          period.endsOn,
        );
        if (
          !members.some(
            (m) =>
              m.employeeId === fields.employeeId &&
              m.projectRoleId === fields.projectRoleId,
          )
        )
          throw new DomainError('ADWAVE_QUALITY_NOT_ASSIGNED');
        const db = this.txHost.tx;
        const key = {
          periodId,
          employeeId: fields.employeeId,
          projectRoleId: fields.projectRoleId,
        };
        const before = await db.adwaveQualityEvaluation.findUnique({
          where: { periodId_employeeId_projectRoleId: key },
        });
        if ((before?.version ?? 0) !== fields.version)
          throw new DomainError('CONCURRENT_MODIFICATION');
        const data = {
          ...fields.scores,
          bonusDecision: fields.bonusDecision,
          comment: fields.comment ?? null,
          updatedById: access.userId,
        };
        const after = before
          ? await db.adwaveQualityEvaluation.update({
              where: { id: before.id },
              data: { ...data, version: { increment: 1 } },
            })
          : await db.adwaveQualityEvaluation.create({
              data: {
                ...data,
                ...key,
                projectId: project.id,
                createdById: access.userId,
              },
            });
        await this.audit.recordChange({
          entityType: 'AdwaveQualityEvaluation',
          entityId: after.id,
          before: before && view(before),
          after: view(after),
        });
        const affectedMonths = await this.staleness.markStale(
          project.directionId,
          monthsBetween(period.startsOn, period.endsOn),
        );
        return { id: after.id, version: after.version, affectedMonths };
      },
    );
  }

  /** Подтверждённые участники, чьё участие пересекается с периодом (срок [from, to)). */
  private members(projectId: string, startsOn: string, endsOn: string) {
    return this.txHost.tx.projectAssignment.findMany({
      where: {
        projectId,
        stage: 'CONFIRMED',
        validFrom: { lte: businessDateToUtc(endsOn) },
        OR: [
          { validTo: null },
          { validTo: { gt: businessDateToUtc(startsOn) } },
        ],
      },
      select: {
        id: true,
        employeeId: true,
        projectRoleId: true,
        validFrom: true,
        validTo: true,
        employee: { select: { fullName: true } },
        projectRole: { select: { code: true, name: true } },
      },
      orderBy: [{ projectRoleId: 'asc' }, { validFrom: 'asc' }],
    });
  }

  private async assertAdwave(projectId: string) {
    const project = await this.txHost.tx.project.findUnique({
      where: { id: projectId },
      select: { directionId: true },
    });
    if (!project || !(await this.rates.applies(project.directionId)))
      throw new DomainError('NOT_FOUND');
  }
}

/** Доля бонуса по шкале без лишних нулей: «100», «50». */
function percentOf(
  total: number | null,
  scale: Parameters<typeof qualityPercent>[0] | undefined,
) {
  const percent = total != null && scale ? qualityPercent(scale, total) : null;
  return percent == null ? null : new MoneyDecimal(percent).toString();
}

type Member = Awaited<ReturnType<QualityEvaluationsService['members']>>[number];

/** Одна строка на сотрудника и роль: интервалы участия всех его отрезков в периоде. */
function groupMembers(members: Member[]) {
  const groups = new Map<
    string,
    {
      employeeId: string;
      employeeName: string;
      projectRoleId: string;
      roleCode: string;
      roleName: string;
      assignmentIds: string[];
      intervals: { from: string; to: string | null }[];
    }
  >();
  for (const m of members) {
    const key = `${m.employeeId}/${m.projectRoleId}`;
    const group = groups.get(key) ?? {
      employeeId: m.employeeId,
      employeeName: m.employee.fullName,
      projectRoleId: m.projectRoleId,
      roleCode: m.projectRole.code,
      roleName: m.projectRole.name,
      assignmentIds: [],
      intervals: [],
    };
    group.assignmentIds.push(m.id);
    group.intervals.push({
      from: day(m.validFrom),
      to: m.validTo ? addDays(day(m.validTo), -1) : null,
    });
    groups.set(key, group);
  }
  return [...groups.values()];
}

type EvaluationRow = Readonly<Record<QualityField, number | null>> & {
  bonusDecision: boolean | null;
  comment: string | null;
};

function scoresOf(row: EvaluationRow) {
  return Object.fromEntries(
    QUALITY_CRITERIA_FIELDS.map((field) => [field, row[field]]),
  ) as Record<QualityField, number | null>;
}

function view(row: EvaluationRow) {
  return {
    ...scoresOf(row),
    bonusDecision: row.bonusDecision,
    comment: row.comment,
  };
}
