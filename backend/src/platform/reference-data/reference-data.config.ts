import type { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/** Запись простого справочника: у всех одинаковые поля (§4.4 плана). */
export interface ReferenceRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly sortOrder: number;
}

type Fields = Partial<Omit<ReferenceRecord, 'id'>>;

export interface ReferenceFilter {
  readonly isActive?: boolean;
  readonly OR?: {
    readonly [field in 'name' | 'code']?: {
      readonly contains: string;
      readonly mode: 'insensitive';
    };
  }[];
}

/** Общая часть делегатов Prisma у всех простых справочников. */
export interface ReferenceTable {
  findMany(args: {
    where: ReferenceFilter;
    orderBy: Partial<Record<keyof ReferenceRecord, 'asc'>>[];
    skip: number;
    take: number;
  }): Promise<ReferenceRecord[]>;
  count(args: { where: ReferenceFilter }): Promise<number>;
  findUnique(args: { where: { id: string } }): Promise<ReferenceRecord | null>;
  create(args: {
    data: Pick<ReferenceRecord, 'code' | 'name'> & Fields;
  }): Promise<ReferenceRecord>;
  update(args: {
    where: { id: string };
    data: Fields;
  }): Promise<ReferenceRecord>;
}

export type DatabaseClient = TransactionHost<TransactionalAdapterPrisma>['tx'];

export interface ReferenceConfig {
  /** Путь: /references/<resource>. */
  readonly resource: string;
  /** Имя сущности в журнале и в OpenAPI, например WorkUnit. */
  readonly entity: string;
  /** Таблица в текущей транзакции. */
  readonly table: (db: DatabaseClient) => ReferenceTable;
  readonly readPermission: string;
  readonly writePermission: string;
  /** На эти коды опирается код системы: такие записи нельзя отправить в архив. */
  readonly systemCodes?: readonly string[];
}
