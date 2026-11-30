import type { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AuditWriter } from '../audit/audit-writer';
import { DomainError } from '../errors/domain-error';
import {
  type Page,
  type StatusPageQueryDto,
  activeFilter,
  pageWindow,
  toPage,
} from '../http/page';
import type {
  ReferenceConfig,
  ReferenceRecord,
  ReferenceTable,
} from './reference-data.config';
import type { CreateReferenceDto, UpdateReferenceDto } from './reference.dto';

/** Один сервис на каждый простой справочник; отличия задаёт ReferenceConfig. */
export class ReferenceDataService {
  constructor(
    private readonly config: ReferenceConfig,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(query: StatusPageQueryDto): Promise<Page<ReferenceRecord>> {
    const search = query.q?.trim();
    const matches = { contains: search ?? '', mode: 'insensitive' } as const;
    const where = {
      isActive: activeFilter(query.status),
      ...(search && { OR: [{ name: matches }, { code: matches }] }),
    };
    const [items, total] = await Promise.all([
      this.table.findMany({
        where,
        // id в конце: порядок однозначный, записи не теряются между страницами
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        ...pageWindow(query),
      }),
      this.table.count({ where }),
    ]);
    return toPage(items.map(toView), total, query);
  }

  async findOne(id: string): Promise<ReferenceRecord> {
    const record = await this.table.findUnique({ where: { id } });
    if (!record) throw new DomainError('NOT_FOUND');
    return toView(record);
  }

  create(dto: CreateReferenceDto): Promise<ReferenceRecord> {
    const { code, name, sortOrder } = dto;
    return this.txHost.withTransaction(async () => {
      const created = toView(
        await this.table.create({ data: { code, name, sortOrder } }),
      );
      await this.recordChange(null, created);
      return created;
    });
  }

  update(id: string, dto: UpdateReferenceDto): Promise<ReferenceRecord> {
    const { name, sortOrder } = dto;
    return this.change(id, { name, sortOrder });
  }

  /** Записи не удаляются: на них ссылаются документы и история. */
  archive(id: string): Promise<ReferenceRecord> {
    return this.change(id, { isActive: false }, ({ code }) => {
      if (this.config.systemCodes?.includes(code)) {
        throw new DomainError('SYSTEM_REFERENCE_PROTECTED', { code });
      }
    });
  }

  restore(id: string): Promise<ReferenceRecord> {
    return this.change(id, { isActive: true });
  }

  private get table(): ReferenceTable {
    return this.config.table(this.txHost.tx);
  }

  private change(
    id: string,
    data: Partial<ReferenceRecord>,
    check?: (before: ReferenceRecord) => void,
  ): Promise<ReferenceRecord> {
    return this.txHost.withTransaction(async () => {
      const before = await this.findOne(id);
      check?.(before);
      const after = toView(await this.table.update({ where: { id }, data }));
      await this.recordChange(before, after);
      return after;
    });
  }

  private recordChange(
    before: ReferenceRecord | null,
    after: ReferenceRecord,
  ): Promise<void> {
    return this.audit.recordChange({
      entityType: this.config.entity,
      entityId: after.id,
      before,
      after,
    });
  }
}

/** Только общие поля: у таблицы могут появиться и другие. */
function toView(record: ReferenceRecord): ReferenceRecord {
  const { id, code, name, isActive, sortOrder } = record;
  return { id, code, name, isActive, sortOrder };
}
