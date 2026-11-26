import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Employee,
  Package,
  PackageItem,
  PackageItemSource,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePackageDto,
  PackageItemDto,
  UpdatePackageDto,
  UpdatePackageItemDto,
} from './dto/package.dto';
import { StatusListQueryDto } from '../common/dto/list-query.dto';
import {
  assertValidPeriod,
  parseOptionalDate,
  toDateString,
} from './date.util';

type PackageWithItems = Package & {
  items: PackageItem[];
  responsibleEmployee: Pick<
    Employee,
    'id' | 'fullName' | 'category' | 'position'
  > | null;
};

@Injectable()
export class PackagesService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly include = {
    items: { orderBy: { sortOrder: 'asc' as const } },
    responsibleEmployee: {
      select: { id: true, fullName: true, category: true, position: true },
    },
  };

  async findAll(query: StatusListQueryDto) {
    const where: Prisma.PackageWhereInput = {};
    const status = query.status ?? 'active';
    if (status === 'active') where.isActive = true;
    if (status === 'archived') where.isActive = false;
    if (query.q?.trim()) {
      where.OR = [
        { name: { contains: query.q.trim(), mode: 'insensitive' } },
        { description: { contains: query.q.trim(), mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.package.findMany({
      where,
      include: this.include,
      orderBy: [{ name: 'asc' }],
    });
    return { items: items.map((p) => this.toPublic(p, false)) };
  }

  async findOne(id: string) {
    const pkg = await this.getOrThrow(id);
    return this.toPublic(pkg, true);
  }

  async create(dto: CreatePackageDto) {
    await this.validateItems(dto.items);
    await this.ensureEmployee(dto.responsibleEmployeeId);
    const validFrom = parseOptionalDate(dto.validFrom) ?? null;
    const validTo = parseOptionalDate(dto.validTo) ?? null;
    assertValidPeriod(validFrom, validTo);
    const pkg = await this.prisma.$transaction(async (tx) => {
      return tx.package.create({
        data: {
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          price: dto.price,
          responsibleEmployeeId: dto.responsibleEmployeeId || null,
          validFrom,
          validTo,
          items: {
            create: dto.items.map((item, index) =>
              this.mapItemCreate(item, index),
            ),
          },
        },
        include: this.include,
      });
    });
    return this.toPublic(pkg, true);
  }

  async update(id: string, dto: UpdatePackageDto) {
    const existing = await this.getOrThrow(id);
    if (dto.items) await this.validateItems(dto.items);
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

    const pkg = await this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.packageItem.deleteMany({ where: { packageId: id } });
      }
      return tx.package.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.responsibleEmployeeId !== undefined
            ? { responsibleEmployeeId: dto.responsibleEmployeeId || null }
            : {}),
          ...(dto.validFrom !== undefined
            ? { validFrom: parseOptionalDate(dto.validFrom) ?? null }
            : {}),
          ...(dto.validTo !== undefined
            ? { validTo: parseOptionalDate(dto.validTo) ?? null }
            : {}),
          ...(dto.items
            ? {
                items: {
                  create: dto.items.map((item, index) =>
                    this.mapItemCreate(item, index),
                  ),
                },
              }
            : {}),
        },
        include: this.include,
      });
    });
    return this.toPublic(pkg, true);
  }

  async archive(id: string) {
    await this.getOrThrow(id);
    const pkg = await this.prisma.package.update({
      where: { id },
      data: { isActive: false },
      include: this.include,
    });
    return this.toPublic(pkg, true);
  }

  async restore(id: string) {
    await this.getOrThrow(id);
    const pkg = await this.prisma.package.update({
      where: { id },
      data: { isActive: true },
      include: this.include,
    });
    return this.toPublic(pkg, true);
  }

  async getEstimatedTotal(id: string) {
    const pkg = await this.getOrThrow(id);
    const estimatedItemsTotal = this.calcEstimated(pkg.items);
    return {
      packageId: pkg.id,
      packagePrice: pkg.price.toString(),
      estimatedItemsTotal: estimatedItemsTotal.toFixed(2),
      itemsCount: pkg.items.length,
      note: 'estimatedItemsTotal is informational and does not replace packagePrice',
    };
  }

  async addItem(packageId: string, dto: PackageItemDto) {
    const pkg = await this.getOrThrow(packageId);
    await this.validateItems([dto]);
    const sortOrder =
      pkg.items.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1;

    await this.prisma.packageItem.create({
      data: {
        packageId,
        ...this.mapItemCreate(dto, sortOrder),
      },
    });
    return this.findOne(packageId);
  }

  async updateItem(
    packageId: string,
    itemId: string,
    dto: UpdatePackageItemDto,
  ) {
    const item = await this.prisma.packageItem.findFirst({
      where: { id: itemId, packageId },
    });
    if (!item) throw new NotFoundException('Package item not found');

    const nextSource = dto.source ?? item.source;
    const nextServiceId =
      dto.serviceId !== undefined ? dto.serviceId : item.serviceId;

    await this.validateItems([
      {
        source: nextSource,
        serviceId: nextServiceId ?? undefined,
        name: dto.name ?? item.name,
        workScope:
          dto.workScope !== undefined
            ? (dto.workScope ?? undefined)
            : (item.workScope ?? undefined),
        quantity: dto.quantity ?? Number(item.quantity),
        unitPrice: dto.unitPrice ?? Number(item.unitPrice),
      },
    ]);

    await this.prisma.packageItem.update({
      where: { id: itemId },
      data: {
        ...(dto.source !== undefined ? { source: dto.source } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.workScope !== undefined
          ? { workScope: dto.workScope?.trim() || null }
          : {}),
        ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
        ...(dto.unitPrice !== undefined ? { unitPrice: dto.unitPrice } : {}),
        ...(dto.source === PackageItemSource.MANUAL
          ? { serviceId: null }
          : dto.serviceId !== undefined
            ? { serviceId: dto.serviceId }
            : {}),
      },
    });
    return this.findOne(packageId);
  }

  async removeItem(packageId: string, itemId: string) {
    const pkg = await this.getOrThrow(packageId);
    const item = pkg.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException('Package item not found');
    if (pkg.items.length <= 1) {
      throw new BadRequestException(
        'Package must keep at least one item. Add another item before removing this one.',
      );
    }

    await this.prisma.packageItem.delete({ where: { id: itemId } });
    return this.findOne(packageId);
  }

  private calcEstimated(items: PackageItem[]) {
    return items.reduce((sum, item) => {
      return sum + Number(item.quantity) * Number(item.unitPrice);
    }, 0);
  }

  private async getOrThrow(id: string): Promise<PackageWithItems> {
    const pkg = await this.prisma.package.findUnique({
      where: { id },
      include: this.include,
    });
    if (!pkg) throw new NotFoundException('Package not found');
    return pkg;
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

  private async validateItems(items: PackageItemDto[]) {
    for (const item of items) {
      if (item.source === PackageItemSource.CATALOG) {
        if (!item.serviceId) {
          throw new BadRequestException(
            'serviceId is required for catalog package items',
          );
        }
        const service = await this.prisma.service.findUnique({
          where: { id: item.serviceId },
        });
        if (!service) {
          throw new BadRequestException(
            `Service ${item.serviceId} not found for package item`,
          );
        }
      } else if (item.serviceId) {
        throw new BadRequestException(
          'Manual package items must not reference serviceId',
        );
      }
    }
  }

  private mapItemCreate(item: PackageItemDto, index: number) {
    return {
      source: item.source,
      serviceId:
        item.source === PackageItemSource.CATALOG ? item.serviceId! : null,
      name: item.name.trim(),
      workScope: item.workScope?.trim() || null,
      quantity: item.quantity ?? 1,
      unitPrice: item.unitPrice,
      sortOrder: index,
    };
  }

  private toPublic(pkg: PackageWithItems, includeItems: boolean) {
    const estimatedItemsTotal = this.calcEstimated(pkg.items);

    return {
      id: pkg.id,
      name: pkg.name,
      code: pkg.code,
      description: pkg.description,
      price: pkg.price.toString(),
      itemsCount: pkg.items.length,
      estimatedItemsTotal: estimatedItemsTotal.toFixed(2),
      isActive: pkg.isActive,
      validFrom: toDateString(pkg.validFrom),
      validTo: toDateString(pkg.validTo),
      responsibleEmployeeId: pkg.responsibleEmployeeId,
      responsibleEmployee: pkg.responsibleEmployee
        ? {
            id: pkg.responsibleEmployee.id,
            fullName: pkg.responsibleEmployee.fullName,
            category: pkg.responsibleEmployee.category,
            position: pkg.responsibleEmployee.position,
          }
        : null,
      createdAt: pkg.createdAt,
      updatedAt: pkg.updatedAt,
      ...(includeItems
        ? {
            items: pkg.items.map((item) => ({
              id: item.id,
              source: item.source,
              serviceId: item.serviceId,
              name: item.name,
              workScope: item.workScope,
              quantity: item.quantity.toString(),
              unitPrice: item.unitPrice.toString(),
              sortOrder: item.sortOrder,
            })),
          }
        : {}),
    };
  }
}
