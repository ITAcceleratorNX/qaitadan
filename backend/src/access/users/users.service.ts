import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, type Role } from '@prisma/client';
import { diffChanges } from '../../platform/audit/audit-diff';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { PrismaService } from '../../platform/database/prisma.service';
import { DomainError } from '../../platform/errors/domain-error';
import { hashPassword } from '../../platform/security/password';
import type { AccessContext } from '../policy/access-context';
import { canChangeRoles } from '../policy/privileged-roles';
import { CreateUserDto } from './dto/create-user.dto';
import { normalizeEmail } from './normalize-email';
import { USER_ROLES_SELECT, rolesOf, toUserView } from './user.view';

const WITH_ROLES = { roles: USER_ROLES_SELECT } as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async create(access: AccessContext, dto: CreateUserDto) {
    this.assertCanChangeRoles(access, [], dto.roles);
    const email = normalizeEmail(dto.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('User with this email already exists');
    }

    // Хеш считается до транзакции: bcrypt медленный, а транзакция должна быть короткой
    const passwordHash = await hashPassword(dto.password);
    return this.txHost.withTransaction(async () => {
      const created = toUserView(
        await this.txHost.tx.user.create({
          data: {
            email,
            passwordHash,
            fullName: dto.fullName,
            isActive: dto.isActive ?? true,
            roles: {
              create: dto.roles.map((role) => ({
                role,
                grantedById: access.userId,
              })),
            },
          },
          include: WITH_ROLES,
        }),
      );
      await this.audit.record({
        action: AuditAction.CREATE,
        entityType: 'User',
        entityId: created.id,
        changes: diffChanges(null, created),
      });
      return created;
    });
  }

  async findAll() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      include: WITH_ROLES,
    });
    return users.map(toUserView);
  }

  async listAssignees() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: 'asc' },
      include: WITH_ROLES,
    });
    return {
      items: users.map((user) => ({
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        roles: rolesOf(user),
      })),
    };
  }

  /** Заменяет набор ролей. Свои роли менять нельзя никому, даже CEO. */
  async setRoles(access: AccessContext, id: string, roles: readonly Role[]) {
    if (access.userId === id) {
      throw new DomainError('OWN_ROLES_CHANGE_FORBIDDEN');
    }

    return this.txHost.withTransaction(async () => {
      const { tx } = this.txHost;
      // Изменения ролей одного пользователя идут по очереди: журнал не путает «было» и «стало»
      await tx.$queryRaw`
        SELECT 1 FROM "users" WHERE "id" = ${id}::uuid FOR NO KEY UPDATE`;
      const before = await this.getView(id);
      // Под блокировкой: между проверкой и записью роли не успеют измениться
      this.assertCanChangeRoles(access, before.roles, roles);

      await tx.userRole.deleteMany({
        where: { userId: id, role: { notIn: [...roles] } },
      });
      // skipDuplicates сохраняет, кто и когда выдал уже имеющиеся роли
      await tx.userRole.createMany({
        data: roles.map((role) => ({
          userId: id,
          role,
          grantedById: access.userId,
        })),
        skipDuplicates: true,
      });

      const after = await this.getView(id);
      const changes = diffChanges(before, after);
      if (Object.keys(changes).length > 0) {
        await this.audit.record({
          action: AuditAction.UPDATE,
          entityType: 'User',
          entityId: id,
          changes,
        });
      }
      return after;
    });
  }

  findById(id: string) {
    return this.getView(id);
  }

  /**
   * Технический администратор не может получить доступ к деньгам через другую учётную
   * запись: ни выдать ей такую роль, ни изменить ту, у которой она есть (§19.1 №25).
   */
  private assertCanChangeRoles(
    access: AccessContext,
    before: readonly Role[],
    after: readonly Role[],
  ): void {
    if (!canChangeRoles(access, before, after)) {
      throw new DomainError('PRIVILEGED_ROLES_FORBIDDEN');
    }
  }

  /** Вне транзакции txHost.tx — обычный клиент Prisma. */
  private async getView(id: string) {
    const user = await this.txHost.tx.user.findUnique({
      where: { id },
      include: WITH_ROLES,
    });
    if (!user) throw new NotFoundException('User not found');
    return toUserView(user);
  }
}
