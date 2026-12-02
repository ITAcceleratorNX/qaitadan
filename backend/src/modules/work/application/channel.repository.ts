import type { AccessContext } from '../../../access/policy';
import type { WorkParent } from './work-parent';
import type { ChannelProvider } from '../domain/event-policy';
export interface ChannelFields {
  readonly externalId?: string | null;
  readonly url?: string | null;
}
export interface ChannelRecord {
  readonly id: string;
  readonly projectId: string | null;
  readonly dealId: string | null;
  readonly provider: ChannelProvider;
  readonly externalId: string | null;
  readonly url: string | null;
  readonly version: number;
}
export abstract class ChannelRepository {
  abstract list(parent: WorkParent): Promise<ChannelRecord[]>;
  abstract put(
    access: AccessContext,
    parent: WorkParent,
    provider: ChannelProvider,
    version: number,
    fields: ChannelFields,
  ): Promise<{ before: ChannelRecord | null; after: ChannelRecord }>;
}
