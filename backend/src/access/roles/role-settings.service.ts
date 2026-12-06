import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { DomainError } from '../../platform/errors/domain-error';
import { assertSelectable, claimVersion } from '../../platform/records';
import type { ResourceGrant } from '../policy/access-catalog';
import type { DirectionMode, RoleDefinition } from '../policy/role-definition';
import {
  type RoleDiff,
  type RoleDraft,
  assertRoleValid,
  diffRole,
} from '../policy/role-draft';
import { RoleDirectory } from './role-directory';

/** Роль, какой её задают при создании. */
export interface RoleInput {
  readonly name: string;
  readonly description: string;
  readonly directionMode: DirectionMode;
  /** Только у режима FIXED. */
  readonly directionIds?: readonly string[] | null;
  readonly grants: readonly ResourceGrant[];
}

/** Изменение: не указанные поля остаются прежними, права и направления — целиком. */
export type RoleChangesInput = Partial<RoleInput>;

/** Основание обязательно (§5.3 плана ролей): второго подтверждения нет. */
export interface ReasonInput {
  readonly reason: string;
}

export interface RoleUpdateInput extends RoleChangesInput, ReasonInput {
  readonly version: number;
}

/**
 * Настройка ролей в CRM (ADR-26, §5 плана ролей). Системные роли не меняются. Изменение роли
 * блокирует её строку: выдача этой роли (AccountChanges) ждёт и получает роль уже новой,
 * а изменение ждёт начатую выдачу и считает держателей вместе с ней.
 */
@Injectable()
export class RoleSettings {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly directory: RoleDirectory,
  ) {}

  /** Что изменится, если создать такую роль. */
  previewNew(input: RoleInput): RoleDiff {
    return diffRole(null, draftOf(input), 0);
  }

  /** Что изменится, если сохранить изменения: та же проверка, что и при сохранении. */
  async preview(id: string, changes: RoleChangesInput): Promise<RoleDiff> {
    await this.assertEditable(id);
    const before = await this.directory.byId(id);
    return diffRole(before, merge(before, changes), await this.holders(id));
  }

  create(input: RoleInput & ReasonInput): Promise<RoleDefinition> {
    const draft = draftOf(input);
    assertRoleValid(diffRole(null, draft, 0));
    return this.txHost.withTransaction(async () => {
      await this.assertNameFree(draft.name);
      await this.assertDirectionsSelectable(draft, []);
      const { id } = await this.txHost.tx.role.create({
        data: {
          name: draft.name,
          description: draft.description,
          directionMode: draft.directionMode,
        },
        select: { id: true },
      });
      await this.writeAccess(id, draft);
      return this.record(id, null, input.reason);
    });
  }

  update(id: string, input: RoleUpdateInput): Promise<RoleDefinition> {
    return this.txHost.withTransaction(async () => {
      await this.lock(id, input.version);
      const before = await this.directory.byId(id);
      const after = merge(before, input);
      assertRoleValid(diffRole(before, after, await this.holders(id)));
      if (after.name !== before.name) await this.assertNameFree(after.name, id);
      await this.assertDirectionsSelectable(after, before.directionIds);

      // Направления удаляются до смены режима: их FK включает режим роли
      await this.txHost.tx.roleDirection.deleteMany({ where: { roleId: id } });
      await this.txHost.tx.roleGrant.deleteMany({ where: { roleId: id } });
      await this.txHost.tx.role.update({
        where: { id },
        data: {
          name: after.name,
          description: after.description,
          directionMode: after.directionMode,
        },
      });
      await this.writeAccess(id, after);
      return this.record(id, before, input.reason);
    });
  }

  /** В архиве роль нельзя выдать; у кого она есть, у тех она остаётся (решение ПМ №34). */
  setActive(
    id: string,
    isActive: boolean,
    { reason }: ReasonInput,
  ): Promise<RoleDefinition> {
    return this.txHost.withTransaction(async () => {
      await this.lock(id);
      const before = await this.directory.byId(id);
      if (before.isActive === isActive) return before;
      await this.txHost.tx.role.update({ where: { id }, data: { isActive } });
      return this.record(id, before, reason);
    });
  }

  /** У скольких людей роль, включая отключённых: их могут включить снова. */
  private holders(roleId: string): Promise<number> {
    return this.txHost.tx.userRole.count({ where: { roleId } });
  }

  private async assertEditable(id: string): Promise<void> {
    const role = await this.txHost.tx.role.findUnique({
      where: { id },
      select: { isSystem: true },
    });
    if (!role) throw new DomainError('NOT_FOUND');
    if (role.isSystem) throw new DomainError('ROLE_SYSTEM_READONLY');
  }

  /**
   * §5.5 плана ролей: claimVersion() и FOR UPDATE строки роли. FOR UPDATE ждёт и выдачу
   * роли, и любую вставку в user_roles: держатели не изменятся, пока роль меняют.
   */
  private async lock(id: string, version?: number): Promise<void> {
    await this.assertEditable(id);
    await claimVersion(this.txHost.tx.role, id, version);
    await this.txHost.tx.$queryRaw`
      SELECT 1 FROM "roles" WHERE "id" = ${id}::uuid FOR UPDATE`;
  }

  /** Названия сравниваются без учёта регистра: «Тимлид» и «тимлид» — одна роль. */
  private async assertNameFree(name: string, roleId?: string): Promise<void> {
    const taken = await this.txHost.tx.role.count({
      where: {
        name: { equals: name, mode: 'insensitive' },
        id: roleId === undefined ? undefined : { not: roleId },
      },
    });
    if (taken > 0) throw new DomainError('ROLE_NAME_TAKEN', { name });
  }

  private assertDirectionsSelectable(
    draft: RoleDraft,
    before: readonly string[],
  ): Promise<void> {
    return assertSelectable(
      this.txHost.tx.direction,
      'DIRECTION_NOT_AVAILABLE',
      draft.directionIds,
      before,
    );
  }

  private async writeAccess(roleId: string, draft: RoleDraft): Promise<void> {
    await this.txHost.tx.roleGrant.createMany({
      data: draft.grants.map((grant) => ({ roleId, ...grant })),
    });
    await this.txHost.tx.roleDirection.createMany({
      data: draft.directionIds.map((directionId) => ({ roleId, directionId })),
    });
  }

  /** Журнал: права и направления до и после, с основанием (§5.3 плана ролей). */
  private async record(
    id: string,
    before: RoleDefinition | null,
    reason: string,
  ): Promise<RoleDefinition> {
    const after = await this.directory.byId(id);
    await this.audit.recordChange({
      entityType: 'Role',
      entityId: id,
      before: before && auditView(before),
      after: auditView(after),
      reason,
    });
    return after;
  }
}

function draftOf(input: RoleInput): RoleDraft {
  return {
    name: input.name,
    description: input.description,
    directionMode: input.directionMode,
    directionIds: input.directionIds ?? [],
    grants: input.grants,
  };
}

function merge(before: RoleDefinition, changes: RoleChangesInput): RoleDraft {
  const directionMode = changes.directionMode ?? before.directionMode;
  return {
    name: changes.name ?? before.name,
    description: changes.description ?? before.description,
    directionMode,
    // Режим сменили без направлений: прежние направления к новому режиму не относятся
    directionIds:
      changes.directionIds === undefined &&
      directionMode === before.directionMode
        ? before.directionIds
        : (changes.directionIds ?? []),
    grants: changes.grants ?? before.grants,
  };
}

/** Что пишется в журнал: без id и кода, они не меняются. */
function auditView(role: RoleDefinition) {
  return {
    name: role.name,
    description: role.description,
    isActive: role.isActive,
    directionMode: role.directionMode,
    directionIds: [...role.directionIds],
    grants: role.grants.map(({ resource, level, scope }) => ({
      resource,
      level,
      scope,
    })),
  };
}
