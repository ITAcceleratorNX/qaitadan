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
  searchFilter,
  toPage,
} from '../../../platform/http/page';
import { specializationKey } from '../domain/specialization-name';

const SELECT = { id: true, code: true, name: true, isActive: true } as const;

interface SpecializationView {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly isActive: boolean;
}

/**
 * Что умеет человек. Новые появляются из карточки сотрудника. Специализацию с кодом задаёт
 * миграция, на неё опираются правила задач, поэтому изменить её нельзя (ТЗ №2, Т8).
 */
@Injectable()
export class SpecializationsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(query: PageRequest & StatusListQueryDto) {
    const where = {
      isActive: activeFilter(query.status),
      name: searchFilter(query.q),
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
    return toPage(items, total, query);
  }

  rename(id: string, name: string) {
    return this.change(id, { name });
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

  /** Если одинаковых названий несколько, подходит специализация с кодом, затем самая старая. */
  private async findByKeys(keys: string[]): Promise<Map<string, string>> {
    const rows = await this.txHost.tx.$queryRaw<{ id: string; key: string }[]>`
      SELECT DISTINCT ON (key) "id", key
      FROM (
        SELECT *, replace(lower("name"), 'ё', 'е') AS key FROM "specializations"
      ) AS s
      WHERE key = ANY(${keys})
      ORDER BY key, "code" IS NULL, "created_at", "id"`;
    return new Map(rows.map(({ id, key }) => [key, id]));
  }

  private async create(name: string): Promise<string> {
    const created = await this.txHost.tx.specialization.create({
      data: { name },
      select: SELECT,
    });
    await this.recordChange(null, created);
    return created.id;
  }

  private change(id: string, data: { name?: string; isActive?: boolean }) {
    return this.txHost.withTransaction(async () => {
      const { specialization } = this.txHost.tx;
      const before = await specialization.findUnique({
        where: { id },
        select: SELECT,
      });
      if (!before) throw new DomainError('NOT_FOUND');
      if (before.code !== null) {
        throw new DomainError('SYSTEM_SPECIALIZATION_PROTECTED');
      }
      const after = await specialization.update({
        where: { id },
        data,
        select: SELECT,
      });
      await this.recordChange(before, after);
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
