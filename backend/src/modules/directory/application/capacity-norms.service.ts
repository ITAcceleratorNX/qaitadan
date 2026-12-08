import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import {
  type DatabaseClient,
  assertSelectable,
} from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { startPeriod } from '../../../platform/time/validity-period';
import type { EnumCode } from '../domain/enum-labels';
import { assertWorkQuantities } from './work-quantities';
import { REFERENCE_SELECT } from './catalog';

/** К чему относится норматив. Роль, сотрудник или оба: личный норматив в этой роли. */
interface NormSubject {
  readonly projectRoleId?: string | null;
  readonly employeeId?: string | null;
  /** null — во всех направлениях. */
  readonly directionId?: string | null;
  readonly metric: EnumCode<'capacityMetric'>;
  /** Только для «единиц в месяц». */
  readonly workUnitId?: string | null;
}

export interface NewCapacityNorm extends NormSubject {
  /** Число строкой, чтобы не терять точность. */
  readonly value: string;
  readonly validFrom: BusinessDate;
}

export interface CapacityNormFilter extends PageRequest {
  readonly projectRoleId?: string;
  readonly employeeId?: string;
  /** Нормативы, которые действуют в этот день. */
  readonly date?: BusinessDate;
}

const SELECT = {
  id: true,
  projectRole: REFERENCE_SELECT,
  employee: { select: { id: true, fullName: true } },
  direction: REFERENCE_SELECT,
  metric: true,
  workUnit: REFERENCE_SELECT,
  value: true,
  validFrom: true,
  validTo: true,
} as const;

const findNorms = (db: DatabaseClient, subject: NormSubject) =>
  db.capacityNorm.findMany({ where: { ...subject }, select: SELECT });

type NormRecord = Awaited<ReturnType<typeof findNorms>>[number];

type NormFilter =
  | { directionId: { in: string[] } }
  | { directionId: null }
  | { employeeId: null }
  | { employee: { managerUserId: string } }
  | { OR: NormFilter[] };

/**
 * Нормативы загрузки. Значения задаёт агентство, в коде их нет (ТЗ §6.1). Порядок
 * применения: личный → роль и направление → роль. Новый норматив не переписывает прежний,
 * а сменяет его с указанной даты.
 */
@Injectable()
export class CapacityNormsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(
    access: AccessContext,
    { projectRoleId, employeeId, date, ...page }: CapacityNormFilter,
  ) {
    const day = date && businessDateToUtc(date);
    const where = {
      AND: [
        visibleNorms(access),
        { projectRoleId, employeeId },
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

  /** Действует до начала следующего такого же норматива, прежний заканчивается накануне. */
  create(
    { userId }: AccessContext,
    { value, validFrom, ...fields }: NewCapacityNorm,
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const subject = {
        metric: fields.metric,
        projectRoleId: fields.projectRoleId ?? null,
        employeeId: fields.employeeId ?? null,
        directionId: fields.directionId ?? null,
        workUnitId: fields.workUnitId ?? null,
      };
      await this.assertLinks(subject);
      await assertWorkQuantities(db, [
        { workUnitId: subject.workUnitId, volume: value },
      ]);

      const same = (await findNorms(db, subject)).map(toView);
      const { interrupted, validTo } = startPeriod(same, validFrom);
      if (interrupted) await this.end(interrupted.period, interrupted.endsOn);

      const created = toView(
        await db.capacityNorm.create({
          data: {
            ...subject,
            value,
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

  private async end(norm: NormView, validTo: BusinessDate): Promise<void> {
    const ended = await this.txHost.tx.capacityNorm.update({
      where: { id: norm.id },
      data: { validTo: businessDateToUtc(validTo) },
      select: SELECT,
    });
    await this.recordChange(norm, toView(ended));
  }

  private async assertLinks(subject: NormSubject): Promise<void> {
    const db = this.txHost.tx;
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

/** Нормативы ролей видны всем, у кого есть право на загрузку, личные — по его области. */
function visibleNorms(access: AccessContext) {
  return scopeWhere<NormFilter>(access, P.WORKLOAD_READ, {
    direction: (directionIds) => ({
      OR: [{ directionId: null }, { directionId: { in: directionIds } }],
    }),
    scopes: {
      TEAM: ({ userId }) => ({
        OR: [{ employeeId: null }, { employee: { managerUserId: userId } }],
      }),
    },
  });
}

function toView(norm: NormRecord) {
  return {
    ...norm,
    value: norm.value.toString(),
    validFrom: utcToBusinessDate(norm.validFrom),
    validTo: norm.validTo && utcToBusinessDate(norm.validTo),
  };
}

type NormView = ReturnType<typeof toView>;

/** В журнале вместо имени сотрудника только id: его можно обезличить (§12.4). */
function toAudit({ employee, ...state }: NormView) {
  return { ...state, employeeId: employee?.id ?? null };
}
