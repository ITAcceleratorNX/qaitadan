import { Body, Controller, Get, Post, Query } from '@nestjs/common';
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
  CreateCapacityNormDto,
} from './dto/capacity-norm.dto';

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
      'Вся история, новые сверху; с date — только действующие в этот день. Тимлид видит нормативы ролей и личные нормативы своей команды. Порядок применения: личный → роль и направление → роль.',
  })
  @ApiDataResponse(CapacityNormResponse, 'page')
  findAll(
    @CurrentAccess() access: AccessContext,
    @Query() query: CapacityNormQueryDto,
  ) {
    return this.norms.findAll(access, query);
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
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary: 'List base rates of project roles',
    description:
      'Видят CEO и опер. директор. До финансового ТЗ только просмотр.',
  })
  @ApiDataResponse(RoleRateCardResponse, 'page')
  findAll(
    @CurrentAccess() access: AccessContext,
    @Query() query: PageQueryDto,
  ) {
    return this.rateCards.findAll(access, query);
  }
}
