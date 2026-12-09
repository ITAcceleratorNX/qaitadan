import type { AccessContext, Permission } from '../../../access/policy';
import type { DatabaseClient } from '../../../platform/records';
import type { ClientRecord } from './client-record';
import type { ClientSummary } from './sales.types';

/** Порт SQL-областей: слой application не зависит от Prisma и infrastructure. */
type ClientWhere = NonNullable<
  NonNullable<Parameters<DatabaseClient['client']['findFirst']>[0]>['where']
>;
export abstract class ClientAccess {
  abstract summaries(
    access: AccessContext,
    ids: readonly string[],
  ): Promise<Map<string, ClientSummary>>;
  abstract where(access: AccessContext, permission: Permission): ClientWhere;
  abstract get(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<ClientRecord>;
}
