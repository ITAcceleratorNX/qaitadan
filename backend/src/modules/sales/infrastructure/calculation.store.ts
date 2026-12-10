import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import { claimVersion } from '../../../platform/records';
import { CatalogSelection } from '../../directory';
import type { RateCardTerms } from '../../finance';
import {
  type CalculationInputs,
  type CalculationPick,
  type CalculationRecord,
  type CalculationService,
  type CalculationSnapshot,
  CalculationStore,
} from '../application/calculation.store';
import {
  CALCULATION_INCLUDE as INCLUDE,
  inputData,
  snapshotData,
  toRecord,
} from './calculation-rows';

const CALCULATION = 'CALCULATION' as const;
/** Одна услуга или пакет — один раз: повторный выбор не удваивает объём. */
function assertUniquePicks(
  picks: readonly CalculationPick[],
  serviceIds: readonly string[],
  packageIds: readonly string[],
) {
  if (
    new Set(serviceIds).size !== serviceIds.length ||
    new Set(packageIds).size !== packageIds.length ||
    picks.some((p) => !p.serviceId === !p.packageId)
  )
    throw new DomainError('PROPOSAL_ITEM_INVALID');
}

@Injectable()
export class PrismaCalculationStore extends CalculationStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly catalog: CatalogSelection,
  ) {
    super();
  }
  roles(ids?: readonly string[]) {
    return this.txHost.tx.projectRole.findMany({
      where: ids ? { id: { in: [...ids] } } : { isActive: true },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }
  /** Базовые ставки ролей на дату: ставка направления заменяет общую. */
  async rates(directionId: string | null, on: Date) {
    const rows = await this.txHost.tx.roleRateCard.findMany({
      where: {
        isActive: true,
        projectRoleId: { not: null },
        OR: [{ directionId: null }, ...(directionId ? [{ directionId }] : [])],
        validFrom: { lte: on },
        AND: [{ OR: [{ validTo: null }, { validTo: { gte: on } }] }],
      },
      include: { tiers: { orderBy: { fromVolume: 'asc' } } },
    });
    const own = new Set(
      rows.filter((r) => r.directionId !== null).map((r) => r.projectRoleId),
    );
    const result = new Map<string, RateCardTerms[]>();
    for (const row of rows) {
      const roleId = row.projectRoleId;
      if (!roleId || (row.directionId === null && own.has(roleId))) continue;
      result.set(roleId, [
        ...(result.get(roleId) ?? []),
        {
          scheme: row.scheme,
          baseSalary: row.baseSalary?.toFixed(2) ?? null,
          plannedProjectsPerPerson: row.plannedProjectsPerPerson,
          ratePerProject: row.ratePerProject?.toFixed(2) ?? null,
          tiers: row.tiers.map((t) => ({
            fromVolume: t.fromVolume.toString(),
            toVolume: t.toVolume?.toString() ?? null,
            fromInclusive: t.fromInclusive,
            toInclusive: t.toInclusive,
            rate: t.rate.toFixed(2),
          })),
        },
      ]);
    }
    return result;
  }
  async profile(on: Date) {
    const row = await this.txHost.tx.financialParameterSet.findFirst({
      where: {
        directionId: null,
        status: { not: 'DRAFT' },
        effectiveFrom: { lte: on },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: on } }],
      },
      include: { adminItems: { select: { monthlyAmount: true } } },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (!row) return null;
    const admin = row.adminItems.reduce(
      (sum, item) => sum.plus(item.monthlyAmount.toString()),
      new MoneyDecimal(0),
    );
    return {
      id: row.id,
      profile: {
        taxRate: row.taxRate.toString(),
        plannedProjectsCount: row.plannedProjectsCount,
        avgAgencyCheck: row.avgAgencyCheck.toFixed(2),
        adminExpensesTotal: admin.toFixed(2),
      },
    };
  }
  /** Пакет раскрывается в услуги; услуга, выбранная явно, не дублируется из пакета. */
  async resolveServices(
    directionId: string | null,
    picks: readonly CalculationPick[],
    before?: CalculationInputs,
  ) {
    const serviceIds = picks.flatMap((p) => (p.serviceId ? [p.serviceId] : []));
    const packageIds = picks.flatMap((p) => (p.packageId ? [p.packageId] : []));
    assertUniquePicks(picks, serviceIds, packageIds);
    await this.catalog.assertLinks(
      directionId,
      {
        serviceIds,
        packageIds,
        workUnitIds: picks.map((p) => p.workUnitId),
      },
      before && {
        serviceIds: before.services.map((s) => s.serviceId),
        packageIds: [],
        workUnitIds: before.services.map((s) => s.workUnitId),
      },
    );
    const db = this.txHost.tx;
    const packageItems = await db.packageItem.findMany({
      where: { packageId: { in: packageIds }, serviceId: { not: null } },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
    const ids = [
      ...new Set([
        ...serviceIds,
        ...packageItems.flatMap((i) => (i.serviceId ? [i.serviceId] : [])),
      ]),
    ];
    const services = new Map(
      (
        await db.service.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, type: true },
        })
      ).map((s) => [s.id, s]),
    );
    const lines: CalculationService[] = [];
    const line = (
      serviceId: string,
      workUnitId: string | null | undefined,
      volume: string | null | undefined,
    ) => {
      const service = services.get(serviceId);
      if (!service || lines.some((l) => l.serviceId === serviceId)) return;
      if (volume != null && !workUnitId)
        throw new DomainError('PROPOSAL_ITEM_INVALID');
      lines.push({
        serviceId,
        name: service.name,
        billingType: service.type,
        workUnitId: workUnitId ?? null,
        volume: volume ?? null,
      });
    };
    for (const pick of picks)
      if (pick.serviceId) line(pick.serviceId, pick.workUnitId, pick.volume);
    for (const item of packageItems)
      if (item.serviceId)
        line(item.serviceId, item.workUnitId, item.volume?.toString());
    return lines;
  }
  async list(dealId: string) {
    const rows = await this.txHost.tx.proposal.findMany({
      where: { dealId, kind: CALCULATION },
      include: INCLUDE,
      orderBy: { versionNo: 'desc' },
    });
    return rows.map(toRecord);
  }
  async get(id: string) {
    const row = await this.txHost.tx.proposal.findFirst({
      where: { id, kind: CALCULATION },
      include: INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toRecord(row);
  }
  number(record: CalculationRecord) {
    return this.txHost.tx.proposal.count({
      where: {
        dealId: record.dealId,
        kind: CALCULATION,
        versionNo: { lte: record.versionNo },
      },
    });
  }
  async claim(id: string, version: number) {
    await claimVersion(this.txHost.tx.proposal, id, version);
  }
  async create(dealId: string, actorId: string, inputs: CalculationInputs) {
    const db = this.txHost.tx;
    // Сделка заблокирована use case: max+1 сериализован, UNIQUE — последний рубеж.
    const last = await db.proposal.aggregate({
      where: { dealId },
      _max: { versionNo: true },
    });
    const row = await db.proposal.create({
      data: {
        ...inputData(inputs),
        dealId,
        kind: CALCULATION,
        currency: 'KZT',
        versionNo: (last._max.versionNo ?? 0) + 1,
        createdById: actorId,
        updatedById: actorId,
      },
      include: INCLUDE,
    });
    return toRecord(row);
  }
  async replace(id: string, actorId: string, inputs: CalculationInputs) {
    const db = this.txHost.tx;
    await db.proposalItem.deleteMany({ where: { proposalId: id } });
    await db.calculationResource.deleteMany({ where: { proposalId: id } });
    const row = await db.proposal.update({
      where: { id },
      data: { ...inputData(inputs), updatedById: actorId },
      include: INCLUDE,
    });
    return toRecord(row);
  }
  async fix(
    record: CalculationRecord,
    actorId: string,
    snapshot: CalculationSnapshot,
  ) {
    const db = this.txHost.tx;
    const at = snapshot.calculatedAt;
    await db.proposal.updateMany({
      where: { dealId: record.dealId, kind: CALCULATION, status: 'APPROVED' },
      data: { status: 'SUPERSEDED' },
    });
    const { totals } = snapshot;
    await db.proposal.update({
      where: { id: record.id },
      data: {
        status: 'APPROVED',
        lockedAt: at,
        approvedAt: at,
        approvedById: actorId,
        updatedById: actorId,
        totalAmount: totals.price,
      },
    });
    await db.economicsCalculation.create({
      data: snapshotData(record.id, actorId, snapshot),
    });
    return this.get(record.id);
  }
  async hasFixed(dealId: string) {
    return (
      (await this.txHost.tx.proposal.count({
        where: { dealId, kind: CALCULATION, status: 'APPROVED' },
      })) > 0
    );
  }
}
