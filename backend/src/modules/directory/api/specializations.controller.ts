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
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { SpecializationResponse } from './dto/directory-response.dto';
import { P, RequirePermission } from '../../../access/policy';
import { SpecializationsService } from '../application/specializations.service';
import {
  CreateSpecializationDto,
  SpecializationQueryDto,
  UpdateSpecializationDto,
} from './dto/specialization.dto';

const SYSTEM_NOTE =
  'Название и активность системной специализации защищены: 422 SYSTEM_SPECIALIZATION_PROTECTED.';

@ApiTags('specializations')
@ApiBearerAuth()
@ApiErrors()
@Controller('specializations')
export class SpecializationsController {
  constructor(private readonly specializations: SpecializationsService) {}

  @Get()
  @RequirePermission(P.EMPLOYEES_READ)
  @ApiOperation({
    summary: 'List specializations',
    description:
      'По умолчанию только действующие. Фильтр направления включает общие специализации.',
  })
  @ApiDataResponse(SpecializationResponse, 'page')
  findAll(@Query() query: SpecializationQueryDto) {
    return this.specializations.findAll(query);
  }

  @Post()
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({ summary: 'Create a specialization' })
  @ApiDataResponse(SpecializationResponse, 'one', 201)
  create(@Body() dto: CreateSpecializationDto) {
    return this.specializations.createEntry(dto);
  }

  @Patch(':id')
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({ summary: 'Update specialization', description: SYSTEM_NOTE })
  @ApiDataResponse(SpecializationResponse)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSpecializationDto,
  ) {
    return this.specializations.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.REFERENCES_WRITE)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Archive specialization',
    description: `У сотрудников она остаётся, но указать её заново нельзя. ${SYSTEM_NOTE}`,
  })
  @ApiDataResponse(SpecializationResponse)
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.specializations.setActive(id, false);
  }

  @Post(':id/restore')
  @RequirePermission(P.REFERENCES_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore specialization from archive' })
  @ApiDataResponse(SpecializationResponse)
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.specializations.setActive(id, true);
  }
}
