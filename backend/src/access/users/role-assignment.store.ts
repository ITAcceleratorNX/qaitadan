import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../platform/errors/domain-error';
import type { HeldRole } from '../policy/role-assignment';
import { ROLE_SELECT, toRoleDefinition } from '../policy/role-rows';

/** Роли пользователя и их направления. Работает внутри текущей транзакции. */
@Injectable()
export class RoleAssignmentStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /**
   * Роли пользователя и выдаваемые роли не меняются до конца транзакции (§5.5 плана ролей):
   * FOR SHARE в порядке id, после блокировки пользователя. Изменение роли ждёт, пока выдача
   * завершится; выдача ждёт изменение роли и получает её уже новой.
   *
   * Возвращает выдаваемые роли, перечитанные под блокировкой. userId = null — учётная запись
   * ещё не создана.
   */
  async lockRoles(
    userId: string | null,
    granted: readonly HeldRole[],
  ): Promise<HeldRole[]> {
    const ids = granted.map(({ role }) => role.id);
    await this.txHost.tx.$queryRaw`
      SELECT 1 FROM "roles"
      WHERE "id" = ANY(${ids}::uuid[])
         OR "id" IN (SELECT "role_id" FROM "user_roles" WHERE "user_id" = ${userId}::uuid)
      ORDER BY "id"
      FOR SHARE`;
    const rows = await this.txHost.tx.role.findMany({
      where: { id: { in: ids } },
      select: ROLE_SELECT,
    });
    return granted.flatMap(({ role, directionIds }) => {
      const row = rows.find(({ id }) => id === role.id);
      return row ? [{ role: toRoleDefinition(row), directionIds }] : [];
    });
  }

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
