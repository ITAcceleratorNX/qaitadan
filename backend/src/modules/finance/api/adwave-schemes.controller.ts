import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { AdwaveSchemesService } from '../application/adwave-schemes.service';
import {
  SchemeDto,
  EditSchemeDto,
  SchemeFilterDto,
  SchemeActionDto,
  SchemeResponse,
} from './dto/adwave-scheme.dto';

@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/adwave-schemes')
export class AdwaveSchemesController {
  constructor(private readonly schemes: AdwaveSchemesService) {}
  @Get()
  @RequirePermission(P.BASE_RATES_READ)
  @ApiOperation({ summary: 'Схемы оплаты AdWave' })
  @ApiDataResponse(SchemeResponse, 'page')
  list(
    @CurrentAccess() access: AccessContext,
    @Query() filter: SchemeFilterDto,
  ) {
    return this.schemes.list(access, filter);
  }
  @Post()
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiOperation({ summary: 'Создать черновик схемы AdWave' })
  @ApiDataResponse(SchemeResponse, 'one', 201)
  create(@CurrentAccess() access: AccessContext, @Body() body: SchemeDto) {
    return this.schemes.save(access, body);
  }
  @Put(':id')
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiOperation({ summary: 'Изменить черновик схемы AdWave' })
  @ApiDataResponse(SchemeResponse)
  edit(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditSchemeDto,
  ) {
    return this.schemes.save(access, body, { id, version: body.version });
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiOperation({ summary: 'Опубликовать версию схемы AdWave' })
  @ApiDataResponse(SchemeResponse)
  publish(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SchemeActionDto,
  ) {
    return this.schemes.action(access, id, body.version, body.reason, true);
  }
  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(P.BASE_RATES_WRITE)
  @ApiOperation({ summary: 'Архивировать схему AdWave' })
  @ApiDataResponse(SchemeResponse)
  archive(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SchemeActionDto,
  ) {
    return this.schemes.action(access, id, body.version, body.reason, false);
  }
}
