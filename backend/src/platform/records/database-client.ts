import type { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/** txHost.tx: текущая транзакция, а вне её — обычный клиент. Только тип, без импорта Prisma. */
export type DatabaseClient = TransactionHost<TransactionalAdapterPrisma>['tx'];
