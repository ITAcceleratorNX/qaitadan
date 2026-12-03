import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  type Type,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiDataResponse,
  ApiErrors,
} from '../http/api-data-response.decorator';
import { ReferenceResponse } from './reference.response';
import { defineAccessRule } from '../http/access-rule';
import { StatusPageQueryDto } from '../http/page';
import type { ReferenceConfig } from './reference-data.config';
import { ReferenceDataService } from './reference-data.service';
import { CreateReferenceDto, UpdateReferenceDto } from './reference.dto';

/** Контроллер /references/<resource>; сервис справочника находится по serviceToken. */
// eslint-disable-next-line max-lines-per-function -- внутри целый класс: правило доступа хранится у метода, поэтому общий базовый класс для всех справочников не подходит
export function createReferenceController(
  { resource, entity, readPermission, writePermission }: ReferenceConfig,
  serviceToken: symbol,
): Type {
  const CanRead = () =>
    defineAccessRule({ kind: 'permission', permission: readPermission });
  const CanWrite = () =>
    defineAccessRule({ kind: 'permission', permission: writePermission });

  @ApiTags('references')
  @ApiBearerAuth()
  @ApiErrors()
  @Controller(`references/${resource}`)
  class ReferenceController {
    constructor(
      @Inject(serviceToken) private readonly service: ReferenceDataService,
    ) {}

    @Get()
    @CanRead()
    @ApiOperation({
      summary: `List ${resource}`,
      description:
        'По умолчанию только действующие. Поиск q — по названию и коду.',
    })
    @ApiDataResponse(ReferenceResponse, 'page')
    findAll(@Query() query: StatusPageQueryDto) {
      return this.service.findAll(query);
    }

    @Get(':id')
    @CanRead()
    @ApiOperation({ summary: `Get one of ${resource}` })
    @ApiDataResponse(ReferenceResponse)
    findOne(@Param('id', ParseUUIDPipe) id: string) {
      return this.service.findOne(id);
    }

    @Post()
    @CanWrite()
    @ApiOperation({ summary: `Add to ${resource}` })
    @ApiDataResponse(ReferenceResponse, 'one', 201)
    create(@Body() dto: CreateReferenceDto) {
      return this.service.create(dto);
    }

    @Patch(':id')
    @CanWrite()
    @ApiOperation({ summary: `Rename or reorder (${resource})` })
    @ApiDataResponse(ReferenceResponse)
    update(
      @Param('id', ParseUUIDPipe) id: string,
      @Body() dto: UpdateReferenceDto,
    ) {
      return this.service.update(id, dto);
    }

    @Post(':id/archive')
    @CanWrite()
    @HttpCode(200)
    @ApiOperation({
      summary: `Archive (${resource})`,
      description:
        'Запись остаётся в документах и истории. Системную нельзя: 422 SYSTEM_REFERENCE_PROTECTED.',
    })
    @ApiDataResponse(ReferenceResponse)
    archive(@Param('id', ParseUUIDPipe) id: string) {
      return this.service.archive(id);
    }

    @Post(':id/restore')
    @CanWrite()
    @HttpCode(200)
    @ApiOperation({ summary: `Restore from archive (${resource})` })
    @ApiDataResponse(ReferenceResponse)
    restore(@Param('id', ParseUUIDPipe) id: string) {
      return this.service.restore(id);
    }
  }

  // По имени класса строится operationId в OpenAPI: он должен быть уникальным
  Object.defineProperty(ReferenceController, 'name', {
    value: `${entity}Controller`,
  });
  return ReferenceController;
}
