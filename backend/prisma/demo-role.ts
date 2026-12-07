import type { PrismaClient } from '@prisma/client';
import {
  assertRoleValid,
  diffRole,
  type RoleDraft,
} from '../src/access/policy/role-draft';
import { diffChanges } from '../src/platform/audit/audit-diff';

// Постоянный id сохраняет результат seed, даже если роль переименовали.
const ROLE_ID = '0f7ebc0c-342a-4d25-b46f-02ae2d47b387';
const draft = {
  name: 'Координатор клиентского сервиса (демо)',
  description:
    'Сверяет клиентскую базу и прайс перед передачей запроса в продажи.',
  directionMode: 'ALL',
  directionIds: [],
  grants: [
    { resource: 'clients', level: 'READ', scope: 'ALL' },
    { resource: 'catalog', level: 'READ', scope: 'ALL' },
  ],
} satisfies RoleDraft;

export async function ensureDemoRole(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.role.findFirst({
      where: {
        OR: [
          { id: ROLE_ID },
          { name: { equals: draft.name, mode: 'insensitive' } },
        ],
      },
    });
    if (existing) return;

    assertRoleValid(diffRole(null, draft, 0));
    const { name, description, directionMode, grants } = draft;
    await tx.role.create({
      data: {
        id: ROLE_ID,
        name,
        description,
        directionMode,
        grants: { create: grants },
      },
    });
    await tx.auditLog.create({
      data: {
        entityId: ROLE_ID,
        entityType: 'Role',
        action: 'CREATE',
        changes: diffChanges(null, { ...draft, isActive: true }),
        reason: 'Демо-данные для приёмки настраиваемых ролей (PR-R6)',
      },
    });
  });
}
