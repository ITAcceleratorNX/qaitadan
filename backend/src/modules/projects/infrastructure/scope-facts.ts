import {
  type AccessContext,
  ownProjectAssignment,
} from '../../../access/policy';
export function scopeItemInclude(access?: AccessContext) {
  return {
    assignments: {
      where: access ? { assignment: ownProjectAssignment(access) } : undefined,
      select: { scopeItemId: true, assignmentId: true, plannedVolume: true },
    },
  } as const;
}
