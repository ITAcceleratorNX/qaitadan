import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, Role } from '@prisma/client';
import { diffChanges } from '../../platform/audit/audit-diff';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { PrismaService } from '../../platform/database/prisma.service';
import { hashPassword } from '../../platform/security/password';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async create(dto: CreateUserDto) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('User with this email already exists');
    }

    // Хеш считается до транзакции: bcrypt медленный, а транзакция должна быть короткой
    const passwordHash = await hashPassword(dto.password);
    return this.txHost.withTransaction(async () => {
      const created = this.toPublic(
        await this.txHost.tx.user.create({
          data: {
            email,
            passwordHash,
            fullName: dto.fullName,
            role: dto.role,
            isActive: dto.isActive ?? true,
          },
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
    });
    return users.map((u) => this.toPublic(u));
  }

  async listAssignees() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: 'asc' },
    });
    return {
      items: users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
      })),
    };
  }

  async updateRole(id: string, role: Role) {
    return this.txHost.withTransaction(async () => {
      const before = await this.txHost.tx.user.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('User not found');

      const after = await this.txHost.tx.user.update({
        where: { id },
        data: { role },
      });
      const changes = diffChanges(this.toPublic(before), this.toPublic(after));
      if (Object.keys(changes).length > 0) {
        await this.audit.record({
          action: AuditAction.UPDATE,
          entityType: 'User',
          entityId: id,
          changes,
        });
      }
      return this.toPublic(after);
    });
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    return this.toPublic(user);
  }

  private toPublic(user: {
    id: string;
    email: string;
    fullName: string;
    role: Role;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
