import { DomainError } from '../../../platform/errors/domain-error';
import { CatalogPrices } from '../application/catalog-prices';
import { CatalogPriceQueryDto } from './dto/catalog.dto';
import { CatalogPriceResponse } from './dto/directory-response.dto';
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
import { ServiceResponse } from './dto/directory-response.dto';
import { P, RequirePermission } from '../../../access/policy';
import { ServicesService } from '../application/services.service';
import { CatalogQueryDto } from './dto/catalog.dto';
import { CreateServiceDto, UpdateServiceDto } from './dto/service.dto';

@ApiTags('catalog-services')
@ApiBearerAuth()
@ApiErrors()
@Controller('catalog/services')
export class ServicesController {
  constructor(
    private readonly services: ServicesService,
    private readonly prices: CatalogPrices,
  ) {}

  @Get()
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({
    summary: 'List services',
    description:
      'По умолчанию только действующие. Поиск q — по названию и описанию. С directionId вместе с услугами направления приходят общие.',
  })
  @ApiDataResponse(ServiceResponse, 'page')
  findAll(@Query() query: CatalogQueryDto) {
    return this.services.findAll(query);
  }

  @Get(':id/prices')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'Price history and selection on a business date' })
  @ApiDataResponse(CatalogPriceResponse, 'page')
  async priceHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CatalogPriceQueryDto,
  ) {
    await this.services.findOne(id);
    return this.prices.history({ serviceId: id }, query);
  }

  @Get(':id/prices/:priceId')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'Get a saved catalog price version' })
  @ApiDataResponse(CatalogPriceResponse)
  async priceVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('priceId', ParseUUIDPipe) priceId: string,
  ) {
    await this.services.findOne(id);
    const price = await this.prices.findOne(priceId);
    if (price.serviceId !== id) throw new DomainError('NOT_FOUND');
    return price;
  }

  @Get(':id')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'Get service by id' })
  @ApiDataResponse(ServiceResponse)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.findOne(id);
  }

  @Post()
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Create service' })
  @ApiDataResponse(ServiceResponse, 'one', 201)
  create(@Body() dto: CreateServiceDto) {
    return this.services.create(dto);
  }

  @Patch(':id')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({
    summary: 'Update service',
    description:
      'Нужна version из последнего ответа. Уже созданные КП, договоры и проекты не меняются.',
  })
  @ApiDataResponse(ServiceResponse)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.services.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.CATALOG_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive service' })
  @ApiDataResponse(ServiceResponse)
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.setActive(id, false);
  }

  @Post(':id/restore')
  @RequirePermission(P.CATALOG_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore service from archive' })
  @ApiDataResponse(ServiceResponse)
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.setActive(id, true);
  }
}
