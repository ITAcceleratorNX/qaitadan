import {
  Body,
  Controller,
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
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { StatusListQueryDto } from '../common/dto/list-query.dto';
import { CreateServiceDto, UpdateServiceDto } from './dto/service.dto';
import { ServicesService } from './services.service';

@ApiTags('catalog-services')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('catalog/services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get()
  @ApiOperation({ summary: 'List services (search + status filter)' })
  findAll(@Query() query: StatusListQueryDto) {
    return this.servicesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get service by id' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.findOne(id);
  }

  @Post()
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Create service' })
  create(@Body() dto: CreateServiceDto) {
    return this.servicesService.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Update service' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.servicesService.update(id, dto);
  }

  @Post(':id/archive')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Archive service' })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.archive(id);
  }

  @Post(':id/restore')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Restore service from archive' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.restore(id);
  }
}
