import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { StatusListQueryDto } from '../../../platform/http/list-query.dto';
import {
  type PageRequest,
  activeFilter,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { DEFAULT_COMPLEXITY_SCALE } from '../domain/complexity-scale';
import type { TeamAssignmentMode } from '../domain/direction-policy';

export interface DirectionFields {
  readonly name: string;
  readonly color: string;
  readonly contractNumberPrefix: string;
  readonly requiresStrategySession: boolean;
  readonly teamAssignmentMode: TeamAssignmentMode;
  readonly prolongationOwnerRoleId: string;
  readonly prolongationLeadDays?: number;
  readonly sortOrder?: number;
}

export interface NewDirection extends DirectionFields {
  readonly code: string;
}

const SELECT = {
  id: true,
  code: true,
  name: true,
  isActive: true,
  sortOrder: true,
  color: true,
  contractNumberPrefix: true,
  requiresStrategySession: true,
  teamAssignmentMode: true,
  prolongationLeadDays: true,
  prolongationOwnerRole: { select: { id: true, code: true, name: true } },
} as const;

/**
 * Направления агентства. Новое создаётся без изменения кода: его правила — поля записи,
 * а шкала сложности копируется из шаблона (§19.1 №19 плана).
 */
@Injectable()
export class DirectionsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(query: PageRequest & StatusListQueryDto) {
    const search = query.q?.trim();
    const matches = { contains: search ?? '', mode: 'insensitive' } as const;
    const where = {
      isActive: activeFilter(query.status),
      ...(search && { OR: [{ name: matches }, { code: matches }] }),
    };
    const { direction } = this.txHost.tx;
    const [items, total] = await Promise.all([
      direction.findMany({
        where,
        select: SELECT,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        ...pageWindow(query),
      }),
      direction.count({ where }),
    ]);
    return toPage(items, total, query);
  }

  async findOne(id: string) {
    const direction = await this.txHost.tx.direction.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!direction) throw new DomainError('NOT_FOUND');
    return direction;
  }

  create(direction: NewDirection) {
    return this.txHost.withTransaction(async () => {
      const created = await this.txHost.tx.direction.create({
        data: {
          ...direction,
          complexityLevels: { create: [...DEFAULT_COMPLEXITY_SCALE] },
        },
        select: SELECT,
      });
      await this.audit.recordChange({
        entityType: 'Direction',
        entityId: created.id,
        before: null,
        after: created,
      });
      return created;
    });
  }

  /** Кода среди полей нет: он постоянный. Поля со значением undefined не меняются. */
  update(id: string, fields: Partial<DirectionFields>) {
    return this.change(id, fields);
  }

  /**
   * В архивном направлении нельзя начать новое, но его записи и права на них остаются:
   * по ним нужно завершить работу.
   */
  setActive(id: string, isActive: boolean) {
    return this.change(id, { isActive });
  }

  private change(
    id: string,
    data: Partial<DirectionFields> & { isActive?: boolean },
  ) {
    return this.txHost.withTransaction(async () => {
      const before = await this.findOne(id);
      const after = await this.txHost.tx.direction.update({
        where: { id },
        data,
        select: SELECT,
      });
      await this.audit.recordChange({
        entityType: 'Direction',
        entityId: id,
        before,
        after,
      });
      return after;
    });
  }
}
