import type { WorkParent } from '../application/work-parent';
interface ProjectRow {
  readonly id: string;
  readonly dealId: string;
  readonly clientId: string;
  readonly directionId: string;
  readonly name: string;
  readonly status: string;
  readonly direction: { readonly requiresStrategySession: boolean };
  readonly assignments?: readonly {
    readonly projectRole: { readonly code: string };
  }[];
}
interface DealRow {
  readonly id: string;
  readonly clientId: string;
  readonly directionId: string | null;
  readonly title: string;
  readonly status: string;
}
/** Родитель уже авторизован через задачу/событие; в read-модель попадает только контекст. */
export function mapWorkParent(
  project: ProjectRow | null,
  deal: DealRow | null,
): WorkParent {
  if (project)
    return {
      id: project.id,
      projectId: project.id,
      dealId: project.dealId,
      clientId: project.clientId,
      directionId: project.directionId,
      name: project.name,
      status: project.status,
      actorMember: (project.assignments?.length ?? 0) > 0,
      actorProjectRoles:
        project.assignments?.map((a) => a.projectRole.code) ?? [],
      requiresStrategySession: project.direction.requiresStrategySession,
    };
  if (!deal) throw new Error('Work record has no parent');
  return {
    id: deal.id,
    projectId: null,
    dealId: deal.id,
    clientId: deal.clientId,
    directionId: deal.directionId,
    name: deal.title,
    status: deal.status,
    actorMember: false,
    actorProjectRoles: [],
    requiresStrategySession: false,
  };
}
