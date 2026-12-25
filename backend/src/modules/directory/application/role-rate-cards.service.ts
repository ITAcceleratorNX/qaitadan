import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  type PageRequest,
  toPage,
} from '../../../platform/http/page';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { startPeriod } from '../../../platform/time/validity-period';
import { assertSelectable } from '../../../platform/records';
import type { EnumCode } from '../domain/enum-labels';
import {
  type PayRules,
  type PayRulesInput,
  resolvePayRules,
} from '../domain/pay-rules';
import { assertTracksDuration, assertWorkQuantities } from './work-quantities';

export interface BaseRateFields extends PayRulesInput {
  readonly specializationId: string;
  readonly directionId?: string | null;
  readonly scheme: EnumCode<'paymentScheme'>;
  readonly baseSalary?: string | null;
  readonly plannedProjectsPerPerson?: number | null;
  readonly ratePerProject?: string | null;
  readonly workUnitId?: string | null;
  readonly tierBasis?: EnumCode<'paymentTierBasis'>;
  readonly tiers?: readonly {
    fromVolume: string;
    toVolume?: string | null;
    fromInclusive: boolean;
    toInclusive: boolean;
    rate: string;
  }[];
  readonly validFrom: string;
  readonly reason: string;
}

const SELECT = {
  id: true,
  specialization: { select: { id: true, code: true, name: true } },
  // Специализация роли: по ней форма условий оставляет только ставки ролей сотрудника
  projectRole: {
    select: { id: true, code: true, name: true, specializationId: true },
  },
  direction: { select: { id: true, code: true, name: true } },
  scheme: true,
  baseSalary: true,
  plannedProjectsPerPerson: true,
  ratePerProject: true,
  tierBasis: true,
  rateBasis: true,
  payPercentSource: true,
  overLimitRule: true,
  commissionPercent: true,
  commissionBase: true,
  commissionEvent: true,
  commissionOnProlongation: true,
  workUnit: { select: { id: true, code: true, name: true } },
  tiers: { orderBy: { fromVolume: 'asc' as const } },
  validFrom: true,
  validTo: true,
  reason: true,
  isActive: true,
  version: true,
  createdById: true,
  createdBy: { select: { fullName: true } },
  createdAt: true,
};
export interface DecimalValue {
  toFixed(digits?: number): string;
}

export interface RateReference {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
}

interface RoleRateCardRecord extends Omit<PayRules, 'commissionPercent'> {
  readonly commissionPercent: DecimalValue | null;
  readonly tierBasis: string;
  readonly id: string;
  readonly specialization: RateReference | null;
  readonly projectRole:
    (RateReference & { readonly specializationId: string | null }) | null;
  readonly direction: RateReference | null;
  readonly scheme: string;
  readonly baseSalary: DecimalValue | null;
  readonly plannedProjectsPerPerson: number | null;
  readonly ratePerProject: DecimalValue | null;
  readonly workUnit: RateReference | null;
  readonly tiers: readonly {
    readonly id: string;
    readonly roleRateCardId: string;
    readonly fromVolume: DecimalValue;
    readonly toVolume: DecimalValue | null;
    readonly fromInclusive: boolean;
    readonly toInclusive: boolean;
    readonly rate: DecimalValue;
  }[];
  readonly validFrom: Date;
  readonly validTo: Date | null;
  readonly reason: string;
  readonly isActive: boolean;
  readonly version: number;
  readonly createdById: string | null;
  readonly createdBy: { readonly fullName: string } | null;
  readonly createdAt: Date;
}

interface RateTierBoundary {
  readonly fromVolume: string;
  readonly toVolume: string | null;
  readonly fromInclusive: boolean;
  readonly toInclusive: boolean;
}

/** Numeric(12,3) comparison without binary floating point. */
export function matchingRateTiers<T extends RateTierBoundary>(
  tiers: readonly T[],
  volume: string,
): T[] {
  const scaled = (value: string) => {
    const [whole = '0', fraction = ''] = value.split('.');
    return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  };
  const amount = scaled(volume);
  return tiers.filter((tier) => {
    const from = scaled(tier.fromVolume);
    const to = tier.toVolume === null ? null : scaled(tier.toVolume);
    return (
      (amount > from || (tier.fromInclusive && amount === from)) &&
      (to === null || amount < to || (tier.toInclusive && amount === to))
    );
  });
}

@Injectable()
export class RoleRateCardsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(
    _access: AccessContext,
    filter: PageRequest & {
      date?: string;
      specializationId?: string;
      directionId?: string;
      status?: 'active' | 'archived' | 'all';
      q?: string;
    },
  ) {
    const { date, specializationId, directionId, status, q, ...page } = filter;
    const day = date ? businessDateToUtc(date) : undefined;
    const where = {
      AND: [
        {
          specializationId,
          isActive:
            status === 'all' ? undefined : status === 'archived' ? false : true,
        },
        directionId ? { OR: [{ directionId: null }, { directionId }] } : {},
        day
          ? {
              validFrom: { lte: day },
              OR: [{ validTo: null }, { validTo: { gte: day } }],
            }
          : {},
        q
          ? {
              OR: [
                { reason: { contains: q, mode: 'insensitive' as const } },
                {
                  specialization: {
                    name: { contains: q, mode: 'insensitive' as const },
                  },
                },
              ],
            }
          : {},
      ],
    };
    const db = this.txHost.tx.roleRateCard;
    const [items, total] = await Promise.all([
      db.findMany({
        where,
        select: SELECT,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.count({ where }),
    ]);
    return toPage(
      items.map((item) => this.view(item)),
      total,
      page,
    );
  }

  async findOne(_access: AccessContext, id: string) {
    const row = await this.txHost.tx.roleRateCard.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return this.view(row);
  }

  async history(access: AccessContext, id: string, page: PageRequest) {
    const row = await this.txHost.tx.roleRateCard.findUnique({ where: { id } });
    if (!row) throw new DomainError('NOT_FOUND');
    const where = {
      specializationId: row.specializationId,
      directionId: row.directionId,
    };
    const db = this.txHost.tx.roleRateCard;
    const [items, total] = await Promise.all([
      db.findMany({
        where,
        select: SELECT,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.count({ where }),
    ]);
    return toPage(
      items.map((item) => this.view(item)),
      total,
      page,
    );
  }

  create(access: AccessContext, fields: BaseRateFields) {
    return this.write(access, fields);
  }

  async newVersion(
    access: AccessContext,
    id: string,
    fields: Omit<BaseRateFields, 'specializationId' | 'directionId'>,
  ) {
    const old = await this.txHost.tx.roleRateCard.findUnique({ where: { id } });
    if (!old) throw new DomainError('NOT_FOUND');
    if (!old.specializationId) throw new DomainError('BASE_RATE_SCOPE_INVALID');
    return this.write(access, {
      ...fields,
      specializationId: old.specializationId,
      directionId: old.directionId,
    });
  }

  setActive(id: string, isActive: boolean, reason: string) {
    return this.txHost.withTransaction(async () => {
      const before = await this.txHost.tx.roleRateCard.findUnique({
        where: { id },
        select: SELECT,
      });
      if (!before) throw new DomainError('NOT_FOUND');
      const after = await this.txHost.tx.roleRateCard.update({
        where: { id },
        data: { isActive, version: { increment: 1 } },
        select: SELECT,
      });
      await this.audit.recordChange({
        entityType: 'RoleRateCard',
        entityId: id,
        before: this.auditState(before),
        after: this.auditState(after),
        reason,
      });
      return this.view(after);
    });
  }

  private write({ userId }: AccessContext, fields: BaseRateFields) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const scope = {
        specializationId: fields.specializationId,
        directionId: fields.directionId ?? null,
      };
      const key = JSON.stringify(scope);
      await db.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      await assertSelectable(
        db.specialization,
        'SPECIALIZATION_NOT_AVAILABLE',
        [fields.specializationId],
      );
      await assertSelectable(db.direction, 'DIRECTION_NOT_AVAILABLE', [
        fields.directionId,
      ]);
      const restrictedScope = await db.specialization.count({
        where: {
          id: fields.specializationId,
          directions: { some: {} },
          ...(fields.directionId
            ? {
                NOT: {
                  directions: { some: { directionId: fields.directionId } },
                },
              }
            : {}),
        },
      });
      if (restrictedScope) throw new DomainError('BASE_RATE_SCOPE_INVALID');
      if (fields.workUnitId)
        await assertSelectable(db.workUnit, 'WORK_UNIT_NOT_AVAILABLE', [
          fields.workUnitId,
        ]);
      const tiers = fields.tiers ?? [];
      if (fields.scheme === 'PER_UNIT' && !tiers.length)
        throw new DomainError('BASE_RATE_TIERS_REQUIRED');
      if (fields.scheme !== 'PER_UNIT' && tiers.length)
        throw new DomainError('BASE_RATE_TIERS_INVALID');
      const hasSalary = fields.baseSalary != null;
      const hasProjectRate = fields.ratePerProject != null;
      const hasPlan = fields.plannedProjectsPerPerson != null;
      const validFields =
        (fields.scheme === 'FIXED' &&
          hasSalary &&
          !hasProjectRate &&
          !hasPlan &&
          !fields.workUnitId) ||
        (fields.scheme === 'PER_PROJECT' &&
          !hasSalary &&
          hasProjectRate &&
          !hasPlan &&
          !fields.workUnitId) ||
        (fields.scheme === 'FIXED_PLUS_PER_PROJECT' &&
          hasSalary &&
          hasProjectRate &&
          hasPlan &&
          !fields.workUnitId) ||
        (fields.scheme === 'PER_UNIT' &&
          !hasSalary &&
          !hasProjectRate &&
          !hasPlan &&
          !!fields.workUnitId) ||
        (fields.scheme === 'MANUAL' && !hasPlan && !fields.workUnitId) ||
        (fields.scheme === 'COMMISSION' &&
          !hasSalary &&
          !hasProjectRate &&
          !hasPlan &&
          !fields.workUnitId);
      const byDuration = fields.tierBasis === 'ITEM_DURATION';
      const rules = resolvePayRules(fields.scheme, fields);
      if (!validFields || !rules || (byDuration && !tiers.length))
        throw new DomainError('BASE_RATE_FIELDS_INVALID');
      if (byDuration) await assertTracksDuration(db, fields.workUnitId ?? null);
      await assertWorkQuantities(
        db,
        tiers.flatMap((tier) => [
          { workUnitId: fields.workUnitId, volume: tier.fromVolume },
          { workUnitId: fields.workUnitId, volume: tier.toVolume },
        ]),
      );
      const same = await db.roleRateCard.findMany({
        where: scope,
        select: { id: true, validFrom: true, validTo: true },
      });
      const { interrupted, validTo } = startPeriod(
        same.map((x) => ({
          ...x,
          validFrom: utcToBusinessDate(x.validFrom),
          validTo: x.validTo && utcToBusinessDate(x.validTo),
        })),
        fields.validFrom,
      );
      if (interrupted) {
        const prior = await db.roleRateCard.findUniqueOrThrow({
          where: { id: interrupted.period.id },
          select: SELECT,
        });
        const ended = await db.roleRateCard.update({
          where: { id: interrupted.period.id },
          data: {
            validTo: businessDateToUtc(interrupted.endsOn),
            version: { increment: 1 },
          },
          select: SELECT,
        });
        await this.audit.recordChange({
          entityType: 'RoleRateCard',
          entityId: prior.id,
          before: this.auditState(prior),
          after: this.auditState(ended),
          reason: fields.reason,
        });
      }
      const created = await db.roleRateCard.create({
        data: {
          ...scope,
          ...rules,
          scheme: fields.scheme,
          tierBasis: fields.tierBasis ?? 'VOLUME',
          baseSalary: fields.baseSalary,
          plannedProjectsPerPerson: fields.plannedProjectsPerPerson,
          ratePerProject: fields.ratePerProject,
          workUnitId: fields.workUnitId,
          validFrom: businessDateToUtc(fields.validFrom),
          validTo: validTo && businessDateToUtc(validTo),
          reason: fields.reason,
          createdById: userId,
          tiers: { create: tiers.map((tier) => ({ ...tier })) },
        },
        select: SELECT,
      });
      await this.audit.recordChange({
        entityType: 'RoleRateCard',
        entityId: created.id,
        before: null,
        after: this.auditState(created),
        reason: fields.reason,
      });
      return this.view(created);
    });
  }

  /** В журнале автор — только createdById (§12.4). */
  private auditState(row: RoleRateCardRecord) {
    const state = this.view(row);
    delete (state as Partial<typeof state>).createdByName;
    return state;
  }

  private view({ createdBy, ...row }: RoleRateCardRecord) {
    return {
      ...row,
      createdByName: createdBy?.fullName ?? null,
      baseSalary: row.baseSalary?.toFixed(2) ?? null,
      ratePerProject: row.ratePerProject?.toFixed(2) ?? null,
      commissionPercent: row.commissionPercent?.toFixed() ?? null,
      plannedProjectsPerPerson:
        row.plannedProjectsPerPerson?.toString() ?? null,
      tiers: row.tiers.map((tier) => ({
        ...tier,
        fromVolume: tier.fromVolume.toFixed(3),
        toVolume: tier.toVolume?.toFixed(3) ?? null,
        rate: tier.rate.toFixed(2),
      })),
      validFrom: utcToBusinessDate(row.validFrom),
      validTo: row.validTo && utcToBusinessDate(row.validTo),
    };
  }
}
