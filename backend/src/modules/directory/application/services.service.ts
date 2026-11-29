import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Employee, Prisma, Service } from '@prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { CreateServiceDto, UpdateServiceDto } from '../api/dto/service.dto';
import { StatusListQueryDto } from '../../../platform/http/list-query.dto';
import {
  assertValidPeriod,
  parseOptionalDate,
  toDateString,
} from '../../../platform/time/date.util';

type ServiceWithResponsible = Service & {
  responsibleEmployee: Pick<
    Employee,
    'id' | 'fullName' | 'category' | 'position'
  > | null;
};

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly include = {
    responsibleEmployee: {
      select: { id: true, fullName: true, category: true, position: true },
    },
  } as const;

  async findAll(query: StatusListQueryDto) {
    const where: Prisma.ServiceWhereInput = {};
    const status = query.status ?? 'active';
    if (status === 'active') where.isActive = true;
    if (status === 'archived') where.isActive = false;
    if (query.q?.trim()) {
      where.OR = [
        { name: { contains: query.q.trim(), mode: 'insensitive' } },
        { description: { contains: query.q.trim(), mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.service.findMany({
      where,
      include: this.include,
      orderBy: [{ name: 'asc' }],
    });
    return { items: items.map((s) => this.toPublic(s)) };
  }

  async findOne(id: string) {
    const service = await this.prisma.service.findUnique({
      where: { id },
      include: this.include,
    });
    if (!service) throw new NotFoundException('Service not found');
    return this.toPublic(service);
  }

  async create(dto: CreateServiceDto) {
    await this.ensureEmployee(dto.responsibleEmployeeId);
    const validFrom = parseOptionalDate(dto.validFrom) ?? null;
    const validTo = parseOptionalDate(dto.validTo) ?? null;
    assertValidPeriod(validFrom, validTo);
    const service = await this.prisma.service.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        type: dto.type,
        unitPrice: dto.unitPrice,
        billingUnit: dto.billingUnit.trim(),
        workScope: dto.workScope?.trim() || null,
        responsibleEmployeeId: dto.responsibleEmployeeId || null,
        validFrom,
        validTo,
      },
      include: this.include,
    });
    return this.toPublic(service);
  }

  async update(id: string, dto: UpdateServiceDto) {
    const existing = await this.prisma.service.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Service not found');
    if (dto.responsibleEmployeeId !== undefined) {
      await this.ensureEmployee(dto.responsibleEmployeeId);
    }
    const validFrom =
      dto.validFrom !== undefined
        ? (parseOptionalDate(dto.validFrom) ?? null)
        : existing.validFrom;
    const validTo =
      dto.validTo !== undefined
        ? (parseOptionalDate(dto.validTo) ?? null)
        : existing.validTo;
    assertValidPeriod(validFrom, validTo);
    const service = await this.prisma.service.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.unitPrice !== undefined ? { unitPrice: dto.unitPrice } : {}),
        ...(dto.billingUnit !== undefined
          ? { billingUnit: dto.billingUnit.trim() }
          : {}),
        ...(dto.workScope !== undefined
          ? { workScope: dto.workScope?.trim() || null }
          : {}),
        ...(dto.responsibleEmployeeId !== undefined
          ? { responsibleEmployeeId: dto.responsibleEmployeeId || null }
          : {}),
        ...(dto.validFrom !== undefined
          ? { validFrom: parseOptionalDate(dto.validFrom) ?? null }
          : {}),
        ...(dto.validTo !== undefined
          ? { validTo: parseOptionalDate(dto.validTo) ?? null }
          : {}),
      },
      include: this.include,
    });
    return this.toPublic(service);
  }

  async archive(id: string) {
    await this.ensureExists(id);
    const service = await this.prisma.service.update({
      where: { id },
      data: { isActive: false },
      include: this.include,
    });
    return this.toPublic(service);
  }

  async restore(id: string) {
    await this.ensureExists(id);
    const service = await this.prisma.service.update({
      where: { id },
      data: { isActive: true },
      include: this.include,
    });
    return this.toPublic(service);
  }

  private async ensureExists(id: string) {
    const service = await this.prisma.service.findUnique({ where: { id } });
    if (!service) throw new NotFoundException('Service not found');
  }

  private async ensureEmployee(employeeId?: string | null) {
    if (!employeeId) return;
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, isActive: true },
    });
    if (!employee) {
      throw new BadRequestException(
        'Responsible employee not found or inactive',
      );
    }
  }

  private toPublic(service: ServiceWithResponsible) {
    return {
      id: service.id,
      name: service.name,
      code: service.code,
      description: service.description,
      type: service.type,
      billingUnit: service.billingUnit,
      workScope: service.workScope,
      unitPrice: service.unitPrice.toString(),
      isActive: service.isActive,
      validFrom: toDateString(service.validFrom),
      validTo: toDateString(service.validTo),
      responsibleEmployeeId: service.responsibleEmployeeId,
      responsibleEmployee: service.responsibleEmployee
        ? {
            id: service.responsibleEmployee.id,
            fullName: service.responsibleEmployee.fullName,
            category: service.responsibleEmployee.category,
            position: service.responsibleEmployee.position,
          }
        : null,
      createdAt: service.createdAt,
      updatedAt: service.updatedAt,
    };
  }
}
