import {
  CatalogPrices,
  currentPriceSelect,
  currentAmount,
} from './catalog-prices';
import { Clock } from '../../../platform/time/clock';
import { toBusinessDate } from '../../../platform/time/business-date';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { pageWindow, toPage } from '../../../platform/http/page';
import {
  type DatabaseClient,
  assertSelectable,
  claimVersion,
} from '../../../platform/records';
import { assertWorkQuantities } from './work-quantities';
import type { EnumCode } from '../domain/enum-labels';
import {
  CATALOG_ORDER,
  CATALOG_SELECT,
  type CatalogFields,
  type CatalogFilter,
  REFERENCE_SELECT,
  assertCatalogLinks,
  catalogWhere,
  toCatalogAudit,
  toCatalogData,
  toPeriodView,
} from './catalog';

export interface ServiceFields extends CatalogFields {
  readonly type: EnumCode<'serviceType'>;
  /** Сумма строкой, чтобы не терять точность. */
  readonly unitPrice?: string | null;
  readonly priceValidFrom?: string;
  readonly specializationIds?: readonly string[];
  readonly billingUnit: string;
  readonly workScope?: string | null;
  readonly workUnitId?: string | null;
  /** Плановый объём в единицах workUnitId, число строкой. */
  readonly baseVolume?: string | null;
}

const SELECT = {
  ...CATALOG_SELECT,
  type: true,
  billingUnit: true,
  workScope: true,
  unitPrice: true,
  requiredSpecializations: { select: { specializationId: true } },
  workUnit: REFERENCE_SELECT,
  baseVolume: true,
} as const;

const selection = (clock: Clock) => ({
  ...SELECT,
  ...currentPriceSelect(clock),
});

const findService = (
  db: DatabaseClient,
  id: string,
  select: ReturnType<typeof selection>,
) => db.service.findUnique({ where: { id }, select });

type ServiceRecord = NonNullable<Awaited<ReturnType<typeof findService>>>;

/**
 * Услуги агентства. Цена — справочная: КП, договор и проект хранят свой снимок, поэтому
 * изменение услуги их не меняет.
 */
@Injectable()
export class ServicesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly prices: CatalogPrices,
    private readonly clock: Clock,
  ) {}

  private get select() {
    return selection(this.clock);
  }

  async findAll(filter: CatalogFilter) {
    const where = catalogWhere(filter);
    const { service } = this.txHost.tx;
    const [items, total] = await Promise.all([
      service.findMany({
        where,
        select: this.select,
        orderBy: [...CATALOG_ORDER],
        ...pageWindow(filter),
      }),
      service.count({ where }),
    ]);
    return toPage(items.map(toView), total, filter);
  }

  async findOne(id: string) {
    return toView(await this.load(id));
  }

  create({ priceValidFrom, specializationIds = [], ...fields }: ServiceFields) {
    return this.txHost.withTransaction(async () => {
      await this.assertLinks({ ...fields, specializationIds });
      const created = toView(
        await this.txHost.tx.service.create({
          data: {
            ...toCatalogData(fields),
            requiredSpecializations: {
              create: specializationIds.map((specializationId) => ({
                specializationId,
              })),
            },
          },
          select: this.select,
        }),
      );
      await this.prices.create(
        { serviceId: created.id },
        fields.unitPrice ?? null,
        priceValidFrom ?? toBusinessDate(this.clock.now()),
      );
      await this.recordChange(null, created);
      return this.findOne(created.id);
    });
  }

  update(
    id: string,
    { version, ...fields }: Partial<ServiceFields> & { version: number },
  ) {
    return this.change(id, fields, version);
  }

  setActive(id: string, isActive: boolean) {
    return this.change(id, { isActive });
  }

  private change(
    id: string,
    fields: Partial<ServiceFields> & { isActive?: boolean },
    version?: number,
  ) {
    return this.txHost.withTransaction(async () => {
      await claimVersion(this.txHost.tx.service, id, version);
      const before = await this.load(id);
      const { priceValidFrom, specializationIds, ...data } = fields;
      await this.assertLinks(fields, before);
      const after = toView(
        await this.txHost.tx.service.update({
          where: { id },
          data: {
            ...toCatalogData(data),
            requiredSpecializations: specializationIds && {
              deleteMany: {},
              create: specializationIds.map((specializationId) => ({
                specializationId,
              })),
            },
          },
          select: this.select,
        }),
      );
      if (fields.unitPrice !== undefined) {
        await this.prices.change(
          { serviceId: id },
          fields.unitPrice,
          priceValidFrom ?? toBusinessDate(this.clock.now()),
        );
      }
      await this.recordChange(toView(before), after);
      return this.findOne(id);
    });
  }

  private async load(id: string): Promise<ServiceRecord> {
    const service = await findService(this.txHost.tx, id, this.select);
    if (!service) throw new DomainError('NOT_FOUND');
    return service;
  }

  private async assertLinks(
    fields: Partial<ServiceFields>,
    before?: ServiceRecord,
  ): Promise<void> {
    await assertCatalogLinks(this.txHost.tx, fields, before);
    const specializationIds =
      fields.specializationIds ??
      before?.requiredSpecializations.map((s) => s.specializationId) ??
      [];
    await assertSelectable(
      this.txHost.tx.specialization,
      'SPECIALIZATION_NOT_AVAILABLE',
      specializationIds,
      before?.requiredSpecializations.map((s) => s.specializationId),
    );
    const directionId =
      fields.directionId === undefined
        ? before?.direction?.id
        : fields.directionId;
    const incompatible = await this.txHost.tx.specialization.count({
      where: {
        id: { in: [...specializationIds] },
        directions: { some: {} },
        ...(directionId
          ? { NOT: { directions: { some: { directionId } } } }
          : {}),
      },
    });
    if (incompatible) throw new DomainError('CATALOG_DIRECTION_MISMATCH');

    await assertSelectable(
      this.txHost.tx.workUnit,
      'WORK_UNIT_NOT_AVAILABLE',
      [fields.workUnitId],
      [before?.workUnit?.id],
    );
    const previous = {
      workUnitId: before?.workUnit?.id,
      volume: before?.baseVolume,
    };
    await assertWorkQuantities(
      this.txHost.tx,
      [
        {
          workUnitId:
            fields.workUnitId === undefined
              ? previous.workUnitId
              : fields.workUnitId,
          volume:
            fields.baseVolume === undefined
              ? previous.volume
              : fields.baseVolume,
        },
      ],
      [previous],
    );
  }

  private recordChange(before: ServiceView | null, after: ServiceView) {
    return this.audit.recordChange({
      entityType: 'Service',
      entityId: after.id,
      before: before && toCatalogAudit(before),
      after: toCatalogAudit(after),
    });
  }
}

function toView({
  requiredSpecializations,
  prices,
  _count,
  ...service
}: ServiceRecord) {
  return {
    ...service,
    ...toPeriodView(service),
    unitPrice: currentAmount({ prices, _count }, service.unitPrice),
    specializationIds: requiredSpecializations.map((s) => s.specializationId),
    baseVolume: service.baseVolume?.toString() ?? null,
  };
}

type ServiceView = ReturnType<typeof toView>;
