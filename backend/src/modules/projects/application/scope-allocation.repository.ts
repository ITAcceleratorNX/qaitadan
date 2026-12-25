import type { ScopeLink } from './project.types';
export abstract class ScopeAllocationRepository {
  abstract execute(
    projectId: string,
    link: ScopeLink,
  ): Promise<{ before: ScopeLink | null; after: ScopeLink }>;
  /** План прежнего исполнителя после передачи остатка; назначение уже закрыто. */
  abstract release(link: ScopeLink): Promise<void>;
}
