import { Clock } from '../../../platform/time/clock';
import { toBusinessDate } from '../../../platform/time/business-date';
import { RequestContext } from '../../../platform/context/request-context';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { startPeriod } from '../../../platform/time/validity-period';

export type PriceSubject = { serviceId: string } | { packageId: string };

@Injectable()
export class CatalogPrices {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly context: RequestContext,
    private readonly audit: AuditWriter,
  ) {}

  /** Caller holds the parent record lock before changing its price history. */
  async create(subject: PriceSubject, amount: string | null, date: string) {
    const db = this.txHost.tx.catalogPriceVersion;
    const periods = await db.findMany({ where: subject });
    const plan = startPeriod(
      periods.map((p) => ({
        ...p,
        validFrom: utcToBusinessDate(p.validFrom),
        validTo: p.validTo && utcToBusinessDate(p.validTo),
      })),
      date,
    );
    if (plan.interrupted) {
      await db.update({
        where: { id: plan.interrupted.period.id },
        data: { validTo: businessDateToUtc(plan.interrupted.endsOn) },
      });
    }
    const created = await db.create({
      data: {
        ...subject,
        amount,
        createdById: this.context.actorUserId,
        validFrom: businessDateToUtc(date),
        validTo: plan.validTo && businessDateToUtc(plan.validTo),
      },
    });
    await this.audit.recordChange({
      entityType: 'CatalogPriceVersion',
      entityId: created.id,
      before: null,
      after: toView(created),
    });
    return created;
  }

  async change(subject: PriceSubject, amount: string | null, date: string) {
    const day = businessDateToUtc(date);
    const existing = await this.txHost.tx.catalogPriceVersion.findFirst({
      where: {
        ...subject,
        validFrom: { lte: day },
        OR: [{ validTo: null }, { validTo: { gte: day } }],
      },
    });
    const equal =
      existing &&
      (amount === null
        ? existing.amount === null
        : existing.amount?.equals(amount));
    if (!equal) await this.create(subject, amount, date);
  }

  async history(subject: PriceSubject, page: PageRequest & { date?: string }) {
    const day = page.date && businessDateToUtc(page.date);
    const where = {
      ...subject,
      ...(day
        ? {
            validFrom: { lte: day },
            OR: [{ validTo: null }, { validTo: { gte: day } }],
          }
        : {}),
    };
    const db = this.txHost.tx.catalogPriceVersion;
    const [items, total] = await Promise.all([
      db.findMany({
        where,
        include: AUTHOR,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.count({ where }),
    ]);
    return toPage(items.map(withAuthor), total, page);
  }

  async findOne(id: string) {
    const found = await this.txHost.tx.catalogPriceVersion.findUnique({
      where: { id },
      include: AUTHOR,
    });
    if (!found) throw new DomainError('NOT_FOUND');
    return withAuthor(found);
  }
}

/** Имя автора — только в ответе API: журнал хранит лишь его id (§12.4). */
const AUTHOR = { createdBy: { select: { fullName: true } } } as const;

function withAuthor<
  T extends Parameters<typeof toView>[0] & {
    createdBy: { fullName: string } | null;
  },
>({ createdBy, ...price }: T) {
  return { ...toView(price), createdByName: createdBy?.fullName ?? null };
}

function toView<
  T extends {
    amount: { toFixed(n: number): string } | null;
    validFrom: Date;
    validTo: Date | null;
  },
>(p: T) {
  return {
    ...p,
    amount: p.amount?.toFixed(2) ?? null,
    validFrom: utcToBusinessDate(p.validFrom),
    validTo: p.validTo && utcToBusinessDate(p.validTo),
  };
}

/** A future price must not become the displayed current price. */
export function currentPriceSelect(clock: Clock) {
  const day = businessDateToUtc(toBusinessDate(clock.now()));
  const where = {
    validFrom: { lte: day },
    OR: [{ validTo: null }, { validTo: { gte: day } }],
  };
  return {
    prices: { select: { amount: true }, where, take: 1 },
    _count: { select: { prices: true } },
  } as const;
}

export function currentAmount(
  record: {
    prices: { amount: { toFixed(digits: number): string } | null }[];
    _count: { prices: number };
  },
  legacy: { toFixed(digits: number): string } | null,
) {
  return (
    (record._count.prices ? record.prices[0]?.amount : legacy)?.toFixed(2) ??
    null
  );
}
