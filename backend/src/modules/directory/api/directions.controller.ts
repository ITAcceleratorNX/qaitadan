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
import { ComplexityLevelsService } from '../application/complexity-levels.service';
import { DirectionsService } from '../application/directions.service';
import {
  CreateDirectionDto,
  UpdateComplexityLevelDto,
  UpdateDirectionDto,
} from './dto/direction.dto';
import {
  ComplexityLevelListResponse,
  ComplexityLevelResponse,
  DirectionResponse,
} from './dto/directory-response.dto';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';

@ApiTags('references')
@ApiBearerAuth()
@ApiErrors()
@Controller('references/directions')
export class DirectionsController {
  constructor(
    private readonly directions: DirectionsService,
    private readonly complexityLevels: ComplexityLevelsService,
  ) {}

  @Get()
  @RequirePermission(P.REFERENCES_READ)
  @ApiDataResponse(DirectionResponse, 'page')
  @ApiOperation({
    summary: 'List directions',
    description:
      'По умолчанию только действующие. Поиск q — по названию и коду.',
  })
  findAll(@Query() query: StatusPageQueryDto) {
    return this.directions.findAll(query);
  }

  @Get(':id')
  @RequirePermission(P.REFERENCES_READ)
  @ApiDataResponse(DirectionResponse)
  @ApiOperation({ summary: 'Get direction by id' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.directions.findOne(id);
  }

  @Get(':id/complexity-levels')
  @RequirePermission(P.REFERENCES_READ)
  @ApiDataResponse(ComplexityLevelListResponse)
  @ApiOperation({ summary: 'Complexity scale of a direction (5 levels)' })
  findComplexityLevels(@Param('id', ParseUUIDPipe) id: string) {
    return this.complexityLevels.findByDirection(id);
  }

  @Post()
  @RequirePermission(P.DIRECTIONS_MANAGE)
  @ApiDataResponse(DirectionResponse, 'one', 201)
  @ApiOperation({
    summary: 'Create direction',
    description:
      'Вместе с направлением создаётся шкала сложности из 5 уровней. Чтобы пользователи увидели новое направление, добавьте его их ролям.',
  })
  create(@Body() dto: CreateDirectionDto) {
    return this.directions.create(dto);
  }

  @Patch(':id')
  @RequirePermission(P.DIRECTIONS_MANAGE)
  @ApiDataResponse(DirectionResponse)
  @ApiOperation({ summary: 'Update direction (code never changes)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDirectionDto,
  ) {
    return this.directions.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.DIRECTIONS_MANAGE)
  @HttpCode(200)
  @ApiDataResponse(DirectionResponse)
  @ApiOperation({
    summary: 'Archive direction',
    description:
      'Его больше нельзя выдать вместе с ролью. Права, которые уже выданы, остаются.',
  })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.directions.setActive(id, false);
  }

  @Post(':id/restore')
  @RequirePermission(P.DIRECTIONS_MANAGE)
  @HttpCode(200)
  @ApiDataResponse(DirectionResponse)
  @ApiOperation({ summary: 'Restore direction from archive' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.directions.setActive(id, true);
  }
}

@ApiTags('references')
@ApiBearerAuth()
@ApiErrors()
@Controller('references/complexity-levels')
export class ComplexityLevelsController {
  constructor(private readonly complexityLevels: ComplexityLevelsService) {}

  @Patch(':id')
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiDataResponse(ComplexityLevelResponse)
  @ApiOperation({ summary: 'Update name, criteria or coefficient of a level' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateComplexityLevelDto,
  ) {
    return this.complexityLevels.update(id, dto);
  }
}
