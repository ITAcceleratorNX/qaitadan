import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Param,
  ParseUUIDPipe,
  HttpCode,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import {
  CapacityNormResponse,
  RoleRateCardResponse,
} from './dto/directory-response.dto';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import { PageQueryDto } from '../../../platform/http/page';
import { CapacityNormsService } from '../application/capacity-norms.service';
import { RoleRateCardsService } from '../application/role-rate-cards.service';
import {
  CapacityNormQueryDto,
  ApplicableCapacityNormQueryDto,
  CreateCapacityNormDto,
  CreateCapacityNormVersionDto,
} from './dto/capacity-norm.dto';
import {
  ArchiveRoleRateCardDto,
  CreateRoleRateCardDto,
  CreateRoleRateCardVersionDto,
  RoleRateCardQueryDto,
} from './dto/role-rate-card.dto';

@ApiTags('capacity')
@ApiBearerAuth()
@ApiErrors()
@Controller('capacity-norms')
export class CapacityNormsController {
  constructor(private readonly norms: CapacityNormsService) {}

  @Get()
  @RequirePermission(P.WORKLOAD_READ)
  @ApiOperation({
    summary: 'List capacity norms',
    description:
      'Нормативы с фильтрами по специализации, уровню, контексту и направлению. date выбирает версии на дату; status=all включает архив. Личные записи ограничены областью workload.read.',
  })
  @ApiDataResponse(CapacityNormResponse, 'page')
  findAll(
    @CurrentAccess() access: AccessContext,
    @Query() query: CapacityNormQueryDto,
  ) {
    return this.norms.findAll(access, query);
  }

  @Get('applicable')
  @RequirePermission(P.WORKLOAD_READ)
  @ApiOperation({
    summary: 'Resolve applicable capacity norm',
    description:
      'Приоритет: личный для направления, личный общий, базовый для направления, общий базовый. Неактивный или несовместимый норматив не рассматривается; если подходящего нет, data=null.',
  })
  @ApiDataResponse(CapacityNormResponse, 'one', 200, true)
  findApplicable(
    @CurrentAccess() access: AccessContext,
    @Query() query: ApplicableCapacityNormQueryDto,
  ) {
    return this.norms.findApplicable(access, query);
  }

  @ApiOperation({ summary: 'Get capacity norm version by ID' })
  @Get(':id')
  @RequirePermission(P.WORKLOAD_READ)
  @ApiDataResponse(CapacityNormResponse)
  findOne(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.norms.findOne(access, id);
  }

  @ApiOperation({ summary: 'List versions of the same capacity scope' })
  @Get(':id/history')
  @RequirePermission(P.WORKLOAD_READ)
  @ApiDataResponse(CapacityNormResponse, 'page')
  history(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.norms.history(access, id, page);
  }

  @ApiOperation({ summary: 'Create a new capacity norm version' })
  @Post(':id/versions')
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiDataResponse(CapacityNormResponse, 'one', 201)
  newVersion(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCapacityNormVersionDto,
  ) {
    return this.norms.newVersion(access, id, dto);
  }

  @ApiOperation({ summary: 'Archive capacity norm version' })
  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiDataResponse(CapacityNormResponse)
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.norms.setActive(id, false);
  }

  @ApiOperation({ summary: 'Restore capacity norm version' })
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiDataResponse(CapacityNormResponse)
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.norms.setActive(id, true);
  }

  @Post()
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({
    summary: 'Set capacity norm from a date',
    description:
      'Прежний такой же норматив закончится накануне и останется в истории.',
  })
  @ApiDataResponse(CapacityNormResponse, 'one', 201)
  create(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateCapacityNormDto,
  ) {
    return this.norms.create(access, dto);
  }
}

@ApiTags('capacity')
@ApiBearerAuth()
@ApiErrors()
@Controller('role-rate-cards')
export class RoleRateCardsController {
  constructor(private readonly rateCards: RoleRateCardsService) {}

  @Get()
  @RequirePermission(P.BASE_RATES_READ)
  @ApiOperation({
    summary: 'List base rates of project roles',
    description:
      'Справочник базовых ставок по специализациям. Чтение отдельно от личной компенсации.',
  })
  @ApiDataResponse(RoleRateCardResponse, 'page')
  findAll(
    @CurrentAccess() access: AccessContext,
    @Query() query: RoleRateCardQueryDto,
  ) {
    return this.rateCards.findAll(access, query);
  }

  @Get(':id')
  @RequirePermission(P.BASE_RATES_READ)
  @ApiDataResponse(RoleRateCardResponse)
  findOne(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rateCards.findOne(access, id);
  }

  @Get(':id/history')
  @RequirePermission(P.BASE_RATES_READ)
  @ApiDataResponse(RoleRateCardResponse, 'page')
  history(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.rateCards.history(access, id, page);
  }

  @Post()
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiDataResponse(RoleRateCardResponse, 'one', 201)
  create(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateRoleRateCardDto,
  ) {
    return this.rateCards.create(access, dto);
  }

  @Post(':id/versions')
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiDataResponse(RoleRateCardResponse, 'one', 201)
  newVersion(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRoleRateCardVersionDto,
  ) {
    return this.rateCards.newVersion(access, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiDataResponse(RoleRateCardResponse)
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ArchiveRoleRateCardDto,
  ) {
    return this.rateCards.setActive(id, false, dto.reason);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiDataResponse(RoleRateCardResponse)
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ArchiveRoleRateCardDto,
  ) {
    return this.rateCards.setActive(id, true, dto.reason);
  }
}
