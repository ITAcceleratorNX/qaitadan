import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { StatusPageQueryDto } from '../../../platform/http/page';
import { WorkUnitsService } from '../application/work-units.service';
import {
  CreateWorkUnitDto,
  UpdateWorkUnitDto,
  WorkUnitResponse,
} from './dto/work-unit.dto';

@ApiTags('references')
@ApiBearerAuth()
@ApiErrors()
@Controller('references/work-units')
export class WorkUnitController {
  constructor(private readonly units: WorkUnitsService) {}

  @Get()
  @RequirePermission(P.REFERENCES_READ)
  @ApiOperation({ summary: 'List work units' })
  @ApiDataResponse(WorkUnitResponse, 'page')
  findAll(@Query() query: StatusPageQueryDto) {
    return this.units.findAll(query);
  }

  @Get(':id')
  @RequirePermission(P.REFERENCES_READ)
  @ApiOperation({ summary: 'Get a work unit' })
  @ApiDataResponse(WorkUnitResponse)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.units.findOne(id);
  }

  @Post()
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({ summary: 'Create a work unit' })
  @ApiDataResponse(WorkUnitResponse, 'one', 201)
  create(@Body() dto: CreateWorkUnitDto) {
    return this.units.create(dto);
  }

  @Patch(':id')
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({
    summary: 'Update a work unit',
    description:
      'Точность применяется к новым и изменённым объёмам. Сохранённые объёмы остаются в истории.',
  })
  @ApiDataResponse(WorkUnitResponse)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkUnitDto,
  ) {
    return this.units.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.REFERENCES_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive a work unit' })
  @ApiDataResponse(WorkUnitResponse)
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.units.setActive(id, false);
  }

  @Post(':id/restore')
  @RequirePermission(P.REFERENCES_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a work unit' })
  @ApiDataResponse(WorkUnitResponse)
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.units.setActive(id, true);
  }
}
