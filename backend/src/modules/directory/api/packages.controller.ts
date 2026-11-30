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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';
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
@Controller('catalog/packages')
export class PackagesController {
  constructor(private readonly packagesService: PackagesService) {}

  @Get()
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'List packages (search + status filter)' })
  findAll(@Query() query: StatusListQueryDto) {
    return this.packagesService.findAll(query);
  }

  @Get(':id/estimated-total')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({
    summary: 'Get estimated items total (informational, ≠ package price)',
  })
  estimatedTotal(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.getEstimatedTotal(id);
  }

  @Get(':id')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'Get package with items and estimated total' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.findOne(id);
  }

  @Post()
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Create package with items' })
  create(@Body() dto: CreatePackageDto) {
    return this.packagesService.create(dto);
  }

  @Patch(':id')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Update package (replace items when provided)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePackageDto,
  ) {
    return this.packagesService.update(id, dto);
  }

  @Post(':id/items')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Add package item (catalog or manual)' })
  addItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PackageItemDto) {
    return this.packagesService.addItem(id, dto);
  }

  @Patch(':id/items/:itemId')
  @RequirePermission(P.CATALOG_WRITE)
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
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Remove package item (at least one must remain)' })
  removeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.packagesService.removeItem(id, itemId);
  }

  @Post(':id/archive')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Archive package' })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.archive(id);
  }

  @Post(':id/restore')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Restore package from archive' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagesService.restore(id);
  }
}
