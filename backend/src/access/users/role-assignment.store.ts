import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../platform/errors/domain-error';
import type { HeldRole } from '../policy/role-assignment';

/** Роли пользователя и их направления. Работает внутри текущей транзакции. */
@Injectable()
export class RoleAssignmentStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /** Архивное направление остаётся у роли, но выдать его заново нельзя. */
  async assertDirectionsAvailable(
    before: readonly HeldRole[],
    after: readonly HeldRole[],
  ): Promise<void> {
    const held = new Set(directionRows(before).map(keyOf));
    const added = new Set(
      directionRows(after)
        .filter((row) => !held.has(keyOf(row)))
        .map(({ directionId }) => directionId),
    );
    const available = await this.txHost.tx.direction.count({
      where: { id: { in: [...added] }, isActive: true },
    });
    if (available !== added.size) {
      throw new DomainError('DIRECTION_NOT_AVAILABLE');
    }
  }

  async replaceAll(
    userId: string,
    held: readonly HeldRole[],
    grantedById: string | null,
  ): Promise<void> {
    const { userRole, userRoleDirection } = this.txHost.tx;
    const roleIds = held.map(({ role }) => role.id);
    // Направления снятых ролей удаляются вместе с ними
    await userRole.deleteMany({
      where: { userId, roleId: { notIn: roleIds } },
    });
    // skipDuplicates сохраняет, кто и когда выдал уже имеющиеся роли
    await userRole.createMany({
      data: roleIds.map((roleId) => ({ userId, roleId, grantedById })),
      skipDuplicates: true,
    });
    await userRoleDirection.deleteMany({ where: { userId } });
    await userRoleDirection.createMany({
      data: directionRows(held).map((row) => ({ userId, ...row })),
    });
  }
}

type DirectionRow = ReturnType<typeof directionRows>[number];

function directionRows(held: readonly HeldRole[]) {
  return held.flatMap(({ role, directionIds }) =>
    directionIds.map((directionId) => ({ roleId: role.id, directionId })),
  );
}

function keyOf({ roleId, directionId }: DirectionRow): string {
  return `${roleId}:${directionId}`;
}
