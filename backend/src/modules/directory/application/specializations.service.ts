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
import { assertSelectable } from '../../../platform/records';
import { specializationKey } from '../domain/specialization-name';

const SELECT = {
  id: true,
  code: true,
  name: true,
  isActive: true,
  isSystem: true,
  directions: {
    select: { directionId: true },
    orderBy: { directionId: 'asc' },
  },
} as const;

interface SpecializationFields {
  readonly name: string;
  readonly directionIds?: readonly string[];
}

/**
 * Специализации заводят в справочнике или из карточки сотрудника. Названия и активность
 * системных специализаций защищены: на них опираются правила задач (ТЗ №2, Т8).
 */
@Injectable()
export class SpecializationsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(query: StatusPageQueryDto & { readonly directionId?: string }) {
    const where = {
      isActive: activeFilter(query.status),
      name: searchFilter(query.q),
      ...(query.directionId && {
        OR: [
          { directions: { none: {} } },
          { directions: { some: { directionId: query.directionId } } },
        ],
      }),
    };
    const { specialization } = this.txHost.tx;
    const [items, total] = await Promise.all([
      specialization.findMany({
        where,
        select: SELECT,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageWindow(query),
      }),
      specialization.count({ where }),
    ]);
    return toPage(items.map(toView), total, query);
  }

  createEntry({
    code,
    name,
    directionIds = [],
  }: SpecializationFields & { readonly code: string }) {
    return this.txHost.withTransaction(async () => {
      await this.assertNameFree(name);
      await this.assertDirections(directionIds, []);
      const created = toView(
        await this.txHost.tx.specialization.create({
          data: {
            code,
            name,
            directions: { create: directionLinks(directionIds) },
          },
          select: SELECT,
        }),
      );
      await this.recordChange(null, created);
      return created;
    });
  }

  update(id: string, fields: Partial<SpecializationFields>) {
    return this.change(id, fields);
  }

  /** Архивную нельзя указать новому сотруднику, у прежних она остаётся. */
  setActive(id: string, isActive: boolean) {
    return this.change(id, { isActive });
  }

  /**
   * id специализаций по названиям; недостающие создаёт. Вызывается в транзакции, в которой
   * сохраняется сотрудник: если она откатится, лишних специализаций не останется.
   */
  async findOrCreate(names: readonly string[]): Promise<string[]> {
    const wanted = new Map(
      names.map((name) => [specializationKey(name), name]),
    );
    const found = await this.findByKeys([...wanted.keys()]);

    const ids: string[] = [];
    for (const [key, name] of wanted) {
      ids.push(found.get(key) ?? (await this.create(name)));
    }
    return ids;
  }

  /** Если одинаковых названий несколько, подходит системная, затем специализация с кодом, затем самая старая. */
  private async findByKeys(keys: string[]): Promise<Map<string, string>> {
    const rows = await this.txHost.tx.$queryRaw<{ id: string; key: string }[]>`
      SELECT DISTINCT ON (key) "id", key
      FROM (
        SELECT *, replace(lower("name"), 'ё', 'е') AS key FROM "specializations"
      ) AS s
      WHERE key = ANY(${keys})
      ORDER BY key, "is_system" DESC, "code" IS NULL, "created_at", "id"`;
    return new Map(rows.map(({ id, key }) => [key, id]));
  }

  private async create(name: string): Promise<string> {
    const created = await this.txHost.tx.specialization.create({
      data: { name },
      select: SELECT,
    });
    await this.recordChange(null, toView(created));
    return created.id;
  }

  private async assertNameFree(name: string, exceptId?: string) {
    const key = specializationKey(name);
    const found = (await this.findByKeys([key])).get(key);
    if (found && found !== exceptId) throw new DomainError('UNIQUE_VIOLATION');
  }

  private assertDirections(
    directionIds: readonly string[],
    before: readonly string[],
  ) {
    return assertSelectable(
      this.txHost.tx.direction,
      'DIRECTION_NOT_AVAILABLE',
      directionIds,
      before,
    );
  }

  private change(
    id: string,
    {
      directionIds,
      ...data
    }: Partial<SpecializationFields> & { isActive?: boolean },
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await db.$queryRaw`SELECT id FROM specializations WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await db.specialization.findUnique({
        where: { id },
        select: SELECT,
      });
      if (!before) throw new DomainError('NOT_FOUND');
      if (
        before.isSystem &&
        (data.name !== undefined || data.isActive !== undefined)
      ) {
        throw new DomainError('SYSTEM_SPECIALIZATION_PROTECTED');
      }
      if (data.name !== undefined && data.name !== before.name)
        await this.assertNameFree(data.name, id);

      if (directionIds !== undefined)
        await this.assertDirections(directionIds, toView(before).directionIds);
      const after = toView(
        await db.specialization.update({
          where: { id },
          data: {
            ...data,
            directions: directionIds && {
              deleteMany: {},
              create: directionLinks(directionIds),
            },
          },
          select: SELECT,
        }),
      );
      await this.recordChange(toView(before), after);
      return after;
    });
  }

  private recordChange(
    before: SpecializationView | null,
    after: SpecializationView,
  ): Promise<void> {
    return this.audit.recordChange({
      entityType: 'Specialization',
      entityId: after.id,
      before,
      after,
    });
  }
}

const directionLinks = (ids: readonly string[]) =>
  ids.map((directionId) => ({ directionId }));

function toView<T extends { directions: readonly { directionId: string }[] }>({
  directions,
  ...entry
}: T) {
  return {
    ...entry,
    directionIds: directions.map(({ directionId }) => directionId),
  };
}

type SpecializationView = {
  readonly id: string;
  readonly directionIds: readonly string[];
};
