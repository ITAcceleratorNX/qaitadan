import {
  Body,
  Controller,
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
import { CreateServiceDto, UpdateServiceDto } from './dto/service.dto';
import { ServicesService } from '../application/services.service';

@ApiTags('catalog-services')
@ApiBearerAuth()
@Controller('catalog/services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get()
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'List services (search + status filter)' })
  findAll(@Query() query: StatusListQueryDto) {
    return this.servicesService.findAll(query);
  }

  @Get(':id')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'Get service by id' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.findOne(id);
  }

  @Post()
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Create service' })
  create(@Body() dto: CreateServiceDto) {
    return this.servicesService.create(dto);
  }

  @Patch(':id')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Update service' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.servicesService.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Archive service' })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.archive(id);
  }

  @Post(':id/restore')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Restore service from archive' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.restore(id);
  }
}
