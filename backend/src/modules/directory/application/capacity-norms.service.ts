import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { claimVersion } from '../../../platform/records';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import {
  type PageRequest,
  activeFilter,
  searchFilter,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { assertSelectable } from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
} from '../../../platform/time/business-date';
import { startPeriod } from '../../../platform/time/validity-period';
import type { EnumCode } from '../domain/enum-labels';
import { assertWorkQuantities } from './work-quantities';
import {
  SELECT,
  findNorms,
  visibleNorms,
  toView,
  toAudit,
  scopeFields,
  subjectOf,
  normSubject,
  type NormSubject,
  type NormView,
} from './capacity-norm-record';

export interface NewCapacityNorm extends NormSubject {
  /** Число строкой, чтобы не терять точность. */
  readonly value?: string | null;
  readonly minValue?: string | null;
  readonly maxValue?: string | null;
  readonly comment?: string | null;
  readonly validFrom: BusinessDate;
}

export interface CapacityNormFilter extends PageRequest {
  readonly projectRoleId?: string;
  readonly employeeId?: string;
  /** BASE — общие нормативы без сотрудника, PERSONAL — личные. */
  readonly kind?: 'BASE' | 'PERSONAL';
  readonly specializationId?: string;
  readonly directionId?: string;
  readonly context?: EnumCode<'capacityContext'>;
  readonly level?: EnumCode<'capacityLevel'>;
  readonly status?: 'active' | 'archived' | 'all';
  readonly q?: string;
  readonly metric?: EnumCode<'capacityMetric'>;
  readonly workUnitId?: string;
  /** Нормативы, которые действуют в этот день. */
  readonly date?: BusinessDate;
}

export interface ApplicableCapacityNormQuery {
  readonly employeeId: string;
  readonly specializationId: string;
  readonly directionId: string;
  readonly metric: EnumCode<'capacityMetric'>;
  readonly workUnitId?: string;
  readonly level?: EnumCode<'capacityLevel'>;
  readonly context: EnumCode<'capacityContext'>;
  readonly periodCount?: number;
  readonly periodUnit?: EnumCode<'capacityPeriodUnit'>;
  readonly date: BusinessDate;
}

/**
 * Версии нормативов загрузки. Значения задаёт компания, в коде их нет.
 * Новый норматив сменяет прежний в той же области с указанной даты.
 * Выбор применимого личного норматива выполняется отдельно (ТЗ04-02).
 */
@Injectable()
export class CapacityNormsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(
    access: AccessContext,
    {
      metric,
      workUnitId,
      projectRoleId,
      employeeId,
      kind,
      specializationId,
      directionId,
      context,
      level,
      status,
      q,
      date,
      ...page
    }: CapacityNormFilter,
  ) {
    const day = date && businessDateToUtc(date);
    const where = {
      AND: [
        visibleNorms(access),
        {
          metric,
          workUnitId,
          projectRoleId,
          employeeId,
          specializationId,
          context,
          level,
          isActive: activeFilter(status),
        },
        directionId ? { OR: [{ directionId: null }, { directionId }] } : {},
        kind === 'BASE' ? { employeeId: null } : {},
        kind === 'PERSONAL' ? { employeeId: { not: null } } : {},
        q
          ? {
              OR: [
                { comment: searchFilter(q) },
                { specialization: { name: searchFilter(q) } },
                { projectRole: { name: searchFilter(q) } },
              ],
            }
          : {},
        day
          ? {
              validFrom: { lte: day },
              OR: [{ validTo: null }, { validTo: { gte: day } }],
            }
          : {},
      ],
    };
    const { capacityNorm } = this.txHost.tx;
    const [items, total] = await Promise.all([
      capacityNorm.findMany({
        where,
        select: SELECT,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      capacityNorm.count({ where }),
    ]);
    return toPage(items.map(toView), total, page);
  }

  /** Selects the first compatible norm from individual/direction to base/global. */
  async findApplicable(
    access: AccessContext,
    query: ApplicableCapacityNormQuery,
  ) {
    const db = this.txHost.tx;
    const employeeId = query.employeeId.toLowerCase();
    const specializationId = query.specializationId.toLowerCase();
    const directionId = query.directionId.toLowerCase();
    const employee = await db.employee.findFirst({
      where: {
        id: employeeId,
        isActive: true,
        isProjectPerformer: true,
        directions: { some: { directionId, direction: { isActive: true } } },
      },
      select: {
        managerUserId: true,
        specializations: {
          where: {
            specializationId,
            specialization: {
              isActive: true,
              OR: [
                { directions: { none: {} } },
                { directions: { some: { directionId } } },
              ],
            },
          },
          select: { level: true },
        },
      },
    });
    const qualification = employee?.specializations[0];
    if (
      !employee ||
      !qualification ||
      (query.level !== undefined && qualification.level !== query.level) ||
      !access.allows(P.WORKLOAD_READ, directionId, {
        SELF: access.employeeId === employeeId,
        TEAM: employee.managerUserId === access.userId,
      })
    )
      return null;

    const day = businessDateToUtc(query.date);
    const periodCount =
      query.periodCount ?? (query.metric === 'UNITS_PER_MONTH' ? 1 : null);
    const periodUnit =
      query.periodUnit ?? (query.metric === 'UNITS_PER_MONTH' ? 'MONTH' : null);
    const rows = await db.capacityNorm.findMany({
      where: {
        AND: [
          visibleNorms(access),
          {
            context: query.context,
            metric: query.metric,
            workUnitId: query.workUnitId ?? null,
            periodCount,
            periodUnit,
            isActive: true,
            validFrom: { lte: day },
            OR: [{ validTo: null }, { validTo: { gte: day } }],
          },
          { OR: [{ employeeId }, { employeeId: null }] },
          { OR: [{ directionId }, { directionId: null }] },
          {
            OR: [
              { specializationId },
              { specializationId: null, projectRoleId: null },
            ],
          },
          qualification.level
            ? { OR: [{ level: qualification.level }, { level: null }] }
            : { level: null },
        ],
      },
      select: SELECT,
    });
    for (const personal of [true, false]) {
      for (const directional of [true, false]) {
        const candidates = rows.filter(
          (row) =>
            (row.employee?.id === employeeId) === personal &&
            (row.direction?.id === directionId) === directional,
        );
        if (candidates.length > 0) {
          candidates.sort(
            (a, b) =>
              Number(Boolean(b.specialization)) -
                Number(Boolean(a.specialization)) ||
              Number(Boolean(b.level)) - Number(Boolean(a.level)) ||
              a.id.localeCompare(b.id),
          );
          const selected = candidates[0];
          if (selected) return toView(selected);
        }
      }
    }
    return null;
  }

  /** Действует до начала следующего такого же норматива, прежний заканчивается накануне. */
  create(
    { userId }: AccessContext,
    { value, validFrom, ...fields }: NewCapacityNorm,
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const { minValue, maxValue, comment, ...scope } = fields;
      const subject = await normSubject(db, scope);
      // Одна область блокируется до чтения периодов, в том числе при первом создании.
      const key = JSON.stringify(scopeFields(subject));
      await db.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      await this.assertLinks(subject);
      await assertWorkQuantities(db, [
        ...[value, minValue, maxValue].map((volume) => ({
          workUnitId: subject.workUnitId,
          volume,
        })),
      ]);

      const same = (await findNorms(db, subject)).map(toView);
      const { interrupted, validTo } = startPeriod(same, validFrom);
      if (interrupted) await this.end(interrupted.period, interrupted.endsOn);

      const created = toView(
        await db.capacityNorm.create({
          data: {
            ...subject,
            value,
            minValue,
            maxValue,
            comment,
            validFrom: businessDateToUtc(validFrom),
            validTo: validTo && businessDateToUtc(validTo),
            createdById: userId,
          },
          select: SELECT,
        }),
      );
      await this.recordChange(null, created);
      return created;
    });
  }

  async findOne(access: AccessContext, id: string) {
    const found = await this.txHost.tx.capacityNorm.findFirst({
      where: { AND: [visibleNorms(access), { id }] },
      select: SELECT,
    });
    if (!found) throw new DomainError('NOT_FOUND');
    return toView(found);
  }

  async history(access: AccessContext, id: string, page: PageRequest) {
    const record = await this.load(id);
    await this.findOne(access, id);
    const where = {
      AND: [visibleNorms(access), scopeFields(subjectOf(record))],
    };
    const db = this.txHost.tx.capacityNorm;
    const [items, total] = await Promise.all([
      db.findMany({
        where,
        select: SELECT,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.count({ where }),
    ]);
    return toPage(items.map(toView), total, page);
  }

  newVersion(
    access: AccessContext,
    id: string,
    values: Pick<
      NewCapacityNorm,
      'value' | 'minValue' | 'maxValue' | 'comment' | 'validFrom'
    >,
  ) {
    return this.txHost.withTransaction(async () => {
      const record = await this.load(id);
      return this.create(access, { ...subjectOf(record), ...values });
    });
  }

  setActive(id: string, isActive: boolean) {
    return this.txHost.withTransaction(async () => {
      await claimVersion(this.txHost.tx.capacityNorm, id);
      const before = toView(
        await this.txHost.tx.capacityNorm.findUniqueOrThrow({
          where: { id },
          select: SELECT,
        }),
      );
      const after = toView(
        await this.txHost.tx.capacityNorm.update({
          where: { id },
          data: { isActive },
          select: SELECT,
        }),
      );
      await this.recordChange(before, after);
      return after;
    });
  }

  private async load(id: string) {
    const record = await this.txHost.tx.capacityNorm.findUnique({
      where: { id },
    });
    if (!record) throw new DomainError('NOT_FOUND');
    return record;
  }

  private async end(norm: NormView, validTo: BusinessDate): Promise<void> {
    const ended = await this.txHost.tx.capacityNorm.update({
      where: { id: norm.id },
      data: { validTo: businessDateToUtc(validTo), version: { increment: 1 } },
      select: SELECT,
    });
    await this.recordChange(norm, toView(ended));
  }

  private async assertLinks(subject: NormSubject): Promise<void> {
    const db = this.txHost.tx;
    await assertSelectable(db.specialization, 'SPECIALIZATION_NOT_AVAILABLE', [
      subject.specializationId,
    ]);
    if (subject.specializationId) {
      const incompatible = await db.specialization.count({
        where: {
          id: subject.specializationId,
          directions: { some: {} },
          ...(subject.directionId
            ? {
                NOT: {
                  directions: { some: { directionId: subject.directionId } },
                },
              }
            : {}),
        },
      });
      if (incompatible) throw new DomainError('CAPACITY_NORM_SCOPE_INVALID');
    }
    await assertSelectable(db.projectRole, 'PROJECT_ROLE_NOT_AVAILABLE', [
      subject.projectRoleId,
    ]);
    await assertSelectable(db.employee, 'EMPLOYEE_NOT_AVAILABLE', [
      subject.employeeId,
    ]);
    await assertSelectable(db.direction, 'DIRECTION_NOT_AVAILABLE', [
      subject.directionId,
    ]);
    await assertSelectable(db.workUnit, 'WORK_UNIT_NOT_AVAILABLE', [
      subject.workUnitId,
    ]);
  }

  private recordChange(before: NormView | null, after: NormView) {
    return this.audit.recordChange({
      entityType: 'CapacityNorm',
      entityId: after.id,
      before: before && toAudit(before),
      after: toAudit(after),
    });
  }
}
