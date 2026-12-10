import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type StatusPageQueryDto,
  activeFilter,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../platform/http/page';

interface UnitFields {
  readonly name: string;
  readonly sortOrder?: number;
  readonly quantityPrecision?: number;
  /** При сдаче нужна длительность каждой штуки (ADR-28). */
  readonly tracksDuration?: boolean;
}

const SELECT = {
  id: true,
  code: true,
  name: true,
  isActive: true,
  sortOrder: true,
  quantityPrecision: true,
  tracksDuration: true,
} as const;

@Injectable()
export class WorkUnitsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(query: StatusPageQueryDto) {
    const matches = searchFilter(query.q);
    const where = {
      isActive: activeFilter(query.status),
      ...(matches && { OR: [{ name: matches }, { code: matches }] }),
    };
    const { workUnit } = this.txHost.tx;
    const [items, total] = await Promise.all([
      workUnit.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        select: SELECT,
        ...pageWindow(query),
      }),
      workUnit.count({ where }),
    ]);
    return toPage(items.map(toView), total, query);
  }

  async findOne(id: string) {
    const row = await this.txHost.tx.workUnit.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toView(row);
  }

  create(data: UnitFields & { readonly code: string }) {
    return this.txHost.withTransaction(async () => {
      const after = toView(
        await this.txHost.tx.workUnit.create({ data, select: SELECT }),
      );
      await this.record(null, after);
      return after;
    });
  }

  update(id: string, data: Partial<UnitFields>) {
    return this.change(id, data);
  }

  setActive(id: string, isActive: boolean) {
    return this.change(id, { isActive });
  }

  private change(
    id: string,
    data: Partial<UnitFields> & { isActive?: boolean },
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await db.$queryRaw`SELECT id FROM work_units WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await this.findOne(id);
      const after = toView(
        await db.workUnit.update({ where: { id }, data, select: SELECT }),
      );
      await this.record(before, after);
      return after;
    });
  }

  private record(before: UnitView | null, after: UnitView) {
    return this.audit.recordChange({
      entityType: 'WorkUnit',
      entityId: after.id,
      before,
      after,
    });
  }
}

function toView<T extends { quantityPrecision: number }>(row: T) {
  const quantityType = row.quantityPrecision === 0 ? 'INTEGER' : 'DECIMAL';
  return { ...row, quantityType };
}

type UnitView = { id: string; quantityType: string };
