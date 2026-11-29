import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../access/auth/jwt-auth.guard';
import { RolesGuard } from '../../../access/policy/roles.guard';
import { Roles } from '../../../access/policy/roles.decorator';
import { StatusListQueryDto } from '../../../platform/http/list-query.dto';
import {
  CreatePackageDto,
  PackageItemDto,
  UpdatePackageDto,
  UpdatePackageItemDto,
} from './dto/package.dto';
import { PackagesService } from '../application/packages.service';

@ApiTags('catalog-packages')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('catalog/packages')
export class PackagesController {
  constructor(private readonly packagesService: PackagesService) {}

  @Get()
  @ApiOperation({ summary: 'List packages (search + status filter)' })
  findAll(@Query() query: StatusListQueryDto) {
    return this.packagesService.findAll(query);
  }

  @Get(':id/estimated-total')
  @ApiOperation({
    summary: 'Get estimated items total (informational, ≠ package price)',
  })
  estimatedTotal(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.getEstimatedTotal(id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get package with items and estimated total' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.findOne(id);
  }

  @Post()
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Create package with items' })
  create(@Body() dto: CreatePackageDto) {
    return this.packagesService.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Update package (replace items when provided)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePackageDto,
  ) {
    return this.packagesService.update(id, dto);
  }

  @Post(':id/items')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Add package item (catalog or manual)' })
  addItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PackageItemDto) {
    return this.packagesService.addItem(id, dto);
  }

  @Patch(':id/items/:itemId')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({
    summary: 'Update package item locally (does not change catalog service)',
  })
  updateItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdatePackageItemDto,
  ) {
    return this.packagesService.updateItem(id, itemId, dto);
  }

  @Delete(':id/items/:itemId')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Remove package item (at least one must remain)' })
  removeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.packagesService.removeItem(id, itemId);
  }

  @Post(':id/archive')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Archive package' })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.archive(id);
  }

  @Post(':id/restore')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Restore package from archive' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.restore(id);
  }
}
