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
import {
  PackageResponse,
  PackageSummaryResponse,
} from './dto/directory-response.dto';
import { P, RequirePermission } from '../../../access/policy';
import { PackagesService } from '../application/packages.service';
import { CatalogQueryDto } from './dto/catalog.dto';
import { CreatePackageDto, UpdatePackageDto } from './dto/package.dto';

@ApiTags('catalog-packages')
@ApiBearerAuth()
@ApiErrors()
@Controller('catalog/packages')
export class PackagesController {
  constructor(
    private readonly packages: PackagesService,
    private readonly prices: CatalogPrices,
  ) {}

  @Get()
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({
    summary: 'List packages',
    description:
      'По умолчанию только действующие. Поиск q — по названию и описанию. С directionId вместе с пакетами направления приходят общие. Состава в списке нет, только число позиций и их сумма.',
  })
  @ApiDataResponse(PackageSummaryResponse, 'page')
  findAll(@Query() query: CatalogQueryDto) {
    return this.packages.findAll(query);
  }

  @Get(':id/prices')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'Price history and selection on a business date' })
  @ApiDataResponse(CatalogPriceResponse, 'page')
  async priceHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CatalogPriceQueryDto,
  ) {
    await this.packages.findOne(id);
    return this.prices.history({ packageId: id }, query);
  }

  @Get(':id/prices/:priceId')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({ summary: 'Get a saved catalog price version' })
  @ApiDataResponse(CatalogPriceResponse)
  async priceVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('priceId', ParseUUIDPipe) priceId: string,
  ) {
    await this.packages.findOne(id);
    const price = await this.prices.findOne(priceId);
    if (price.packageId !== id) throw new DomainError('NOT_FOUND');
    return price;
  }

  @Get(':id')
  @RequirePermission(P.CATALOG_READ)
  @ApiOperation({
    summary: 'Get package with items',
    description:
      'estimatedItemsTotal — сумма позиций для справки, цена пакета от неё не зависит.',
  })
  @ApiDataResponse(PackageResponse)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.packages.findOne(id);
  }

  @Post()
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({ summary: 'Create package with items' })
  @ApiDataResponse(PackageResponse, 'one', 201)
  create(@Body() dto: CreatePackageDto) {
    return this.packages.create(dto);
  }

  @Patch(':id')
  @RequirePermission(P.CATALOG_WRITE)
  @ApiOperation({
    summary: 'Update package',
    description:
      'Нужна version из последнего ответа. Переданный состав items заменяет прежний целиком. Уже созданные КП, договоры и проекты не меняются.',
  })
  @ApiDataResponse(PackageResponse)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePackageDto,
  ) {
    return this.packages.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.CATALOG_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive package' })
  @ApiDataResponse(PackageResponse)
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.packages.setActive(id, false);
  }

  @Post(':id/restore')
  @RequirePermission(P.CATALOG_WRITE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore package from archive' })
  @ApiDataResponse(PackageResponse)
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.packages.setActive(id, true);
  }
}
