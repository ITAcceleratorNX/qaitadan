import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Employee, Prisma, Specialization, User } from '@prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import {
  CreateEmployeeDto,
  EmployeeListQueryDto,
  UpdateEmployeeDto,
} from '../api/dto/employee.dto';

type EmployeeWithSpecs = Employee & {
  specializations: { specialization: Specialization }[];
  managerUser: Pick<User, 'id' | 'fullName' | 'email' | 'role'> | null;
};

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly include = {
    specializations: { include: { specialization: true } },
    managerUser: {
      select: { id: true, fullName: true, email: true, role: true },
    },
  };

  async findAll(query: EmployeeListQueryDto) {
    const where: Prisma.EmployeeWhereInput = {};
    const status = query.status ?? 'active';
    if (status === 'active') where.isActive = true;
    if (status === 'archived') where.isActive = false;
    if (query.category) where.category = query.category;
    if (query.q?.trim()) {
      where.OR = [
        { fullName: { contains: query.q.trim(), mode: 'insensitive' } },
        { position: { contains: query.q.trim(), mode: 'insensitive' } },
        { email: { contains: query.q.trim(), mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.employee.findMany({
      where,
      include: this.include,
      orderBy: [{ fullName: 'asc' }],
    });
    return { items: items.map((e) => this.toPublic(e)) };
  }

  async findOne(id: string) {
    const employee = await this.getOrThrow(id);
    return this.toPublic(employee);
  }

  async create(dto: CreateEmployeeDto) {
    await this.ensureUser(dto.managerUserId);
    const employee = await this.prisma.$transaction(async (tx) => {
      const specs = await this.resolveSpecializations(tx, dto.specializations);
      return tx.employee.create({
        data: {
          fullName: dto.fullName.trim(),
          category: dto.category,
          baseRate: dto.baseRate,
          rateUnit: dto.rateUnit.trim(),
          position: dto.position?.trim() || null,
          email: dto.email?.trim() || null,
          phone: dto.phone?.trim() || null,
          notes: dto.notes?.trim() || null,
          managerUserId: dto.managerUserId || null,
          specializations: {
            create: specs.map((s) => ({ specializationId: s.id })),
          },
        },
        include: this.include,
      });
    });
    return this.toPublic(employee);
  }

  async update(id: string, dto: UpdateEmployeeDto) {
    await this.getOrThrow(id);
    if (dto.managerUserId !== undefined) {
      await this.ensureUser(dto.managerUserId);
    }
    const employee = await this.prisma.$transaction(async (tx) => {
      if (dto.specializations) {
        const specs = await this.resolveSpecializations(
          tx,
          dto.specializations,
        );
        await tx.employeeSpecialization.deleteMany({
          where: { employeeId: id },
        });
        await tx.employeeSpecialization.createMany({
          data: specs.map((s) => ({
            employeeId: id,
            specializationId: s.id,
          })),
        });
      }

      return tx.employee.update({
        where: { id },
        data: {
          ...(dto.fullName !== undefined
            ? { fullName: dto.fullName.trim() }
            : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.baseRate !== undefined ? { baseRate: dto.baseRate } : {}),
          ...(dto.rateUnit !== undefined
            ? { rateUnit: dto.rateUnit.trim() }
            : {}),
          ...(dto.position !== undefined
            ? { position: dto.position?.trim() || null }
            : {}),
          ...(dto.email !== undefined
            ? { email: dto.email?.trim() || null }
            : {}),
          ...(dto.phone !== undefined
            ? { phone: dto.phone?.trim() || null }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(dto.managerUserId !== undefined
            ? { managerUserId: dto.managerUserId || null }
            : {}),
        },
        include: this.include,
      });
    });
    return this.toPublic(employee);
  }

  async archive(id: string) {
    await this.getOrThrow(id);
    const employee = await this.prisma.employee.update({
      where: { id },
      data: { isActive: false },
      include: this.include,
    });
    return this.toPublic(employee);
  }

  async restore(id: string) {
    await this.getOrThrow(id);
    const employee = await this.prisma.employee.update({
      where: { id },
      data: { isActive: true },
      include: this.include,
    });
    return this.toPublic(employee);
  }

  async listSpecializations(q?: string) {
    const where: Prisma.SpecializationWhereInput = {};
    if (q?.trim()) {
      where.name = { contains: q.trim(), mode: 'insensitive' };
    }
    const items = await this.prisma.specialization.findMany({
      where,
      orderBy: { name: 'asc' },
    });
    return {
      items: items.map((s) => ({ id: s.id, name: s.name })),
    };
  }

  private async getOrThrow(id: string): Promise<EmployeeWithSpecs> {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      include: this.include,
    });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }

  private async ensureUser(userId?: string | null) {
    if (!userId) return;
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true },
    });
    if (!user) {
      throw new BadRequestException('Manager user not found or inactive');
    }
  }

  private async resolveSpecializations(
    tx: Prisma.TransactionClient,
    names: string[],
  ): Promise<Specialization[]> {
    const cleaned = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    if (cleaned.length === 0) {
      throw new BadRequestException('At least one specialization is required');
    }

    const result: Specialization[] = [];
    for (const name of cleaned) {
      const spec = await tx.specialization.upsert({
        where: { name },
        create: { name },
        update: {},
      });
      result.push(spec);
    }
    return result;
  }

  private toPublic(employee: EmployeeWithSpecs) {
    return {
      id: employee.id,
      fullName: employee.fullName,
      category: employee.category,
      position: employee.position,
      email: employee.email,
      phone: employee.phone,
      baseRate: employee.baseRate.toString(),
      rateUnit: employee.rateUnit,
      isActive: employee.isActive,
      notes: employee.notes,
      managerUserId: employee.managerUserId,
      managerUser: employee.managerUser
        ? {
            id: employee.managerUser.id,
            fullName: employee.managerUser.fullName,
            email: employee.managerUser.email,
            role: employee.managerUser.role,
          }
        : null,
      specializations: employee.specializations.map((s) => ({
        id: s.specialization.id,
        name: s.specialization.name,
      })),
      createdAt: employee.createdAt,
      updatedAt: employee.updatedAt,
    };
  }
}
