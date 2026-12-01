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
import { StatusPageQueryDto } from '../../../platform/http/page';
import { SpecializationsService } from '../application/specializations.service';
import { RenameSpecializationDto } from './dto/specialization.dto';

const SYSTEM_NOTE =
  'Специализацию с кодом изменить нельзя: 422 SYSTEM_SPECIALIZATION_PROTECTED.';

@ApiTags('specializations')
@ApiBearerAuth()
@Controller('specializations')
export class SpecializationsController {
  constructor(private readonly specializations: SpecializationsService) {}

  @Get()
  @RequirePermission(P.EMPLOYEES_READ)
  @ApiOperation({
    summary: 'List specializations',
    description:
      'По умолчанию только действующие. Новые создаются вместе с карточкой сотрудника.',
  })
  findAll(@Query() query: StatusPageQueryDto) {
    return this.specializations.findAll(query);
  }

  @Patch(':id')
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({ summary: 'Rename specialization', description: SYSTEM_NOTE })
  rename(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { name }: RenameSpecializationDto,
  ) {
    return this.specializations.rename(id, name);
  }

  @Post(':id/archive')
  @RequirePermission(P.REFERENCES_WRITE)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Archive specialization',
    description: `У сотрудников она остаётся, но указать её заново нельзя. ${SYSTEM_NOTE}`,
  })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.specializations.setActive(id, false);
  }

  @Post(':id/restore')
  @RequirePermission(P.REFERENCES_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore specialization from archive' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.specializations.setActive(id, true);
  }
}
