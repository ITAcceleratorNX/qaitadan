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
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import { presentClient } from './client.presenter';
import { ClientDuplicates } from '../application/client-duplicates';
import { ClientsService } from '../application/clients.service';
import {
  DuplicateCheckResponse,
  DuplicateProbeDto,
} from './dto/client-duplicates.dto';
import {
  CreateClientDto,
  UpdateClientDto,
  ClientListQueryDto,
} from './dto/client.dto';
import { ClientResponse } from './dto/sales-response.dto';
import {
  ApiErrors,
  ApiDataResponse,
} from '../../../platform/http/api-data-response.decorator';

@ApiTags('clients')
@ApiBearerAuth()
@ApiErrors()
@Controller('clients')
export class ClientsController {
  constructor(
    private readonly clients: ClientsService,
    private readonly duplicates: ClientDuplicates,
  ) {}
  @Post('duplicates')
  @HttpCode(200)
  @RequirePermission(P.CLIENT_WRITE)
  @ApiDataResponse(DuplicateCheckResponse)
  @ApiOperation({
    summary: 'Проверить дубли перед созданием или правкой клиента',
    description:
      'Название, БИН/ИИН, телефон и e-mail контактов. Совпадение — предупреждение, не объединение.',
  })
  checkDuplicates(
    @CurrentAccess() access: AccessContext,
    @Body() dto: DuplicateProbeDto,
  ) {
    return this.duplicates.check(access, dto);
  }
  @Get()
  @RequirePermission(P.CLIENT_MINIMAL_READ)
  @ApiDataResponse(ClientResponse, 'page')
  @ApiOperation({
    summary: 'Клиенты с учётом области и набора полей',
    description:
      'Поиск только по видимому названию. Контакты — отдельным запросом.',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Query() query: ClientListQueryDto,
  ) {
    const page = await this.clients.list(access, query);
    return {
      ...page,
      items: page.items.map((row) => presentClient(access, row)),
    };
  }
  @Get(':id')
  @RequirePermission(P.CLIENT_MINIMAL_READ)
  @ApiDataResponse(ClientResponse)
  @ApiOperation({ summary: 'Карточка клиента' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentClient(access, await this.clients.get(access, id));
  }
  @Post()
  @RequirePermission(P.CLIENT_WRITE)
  @ApiDataResponse(ClientResponse, 'one', 201)
  @ApiOperation({ summary: 'Создать клиента' })
  async create(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateClientDto,
  ) {
    return presentClient(access, await this.clients.create(access, dto));
  }
  @Patch(':id')
  @RequirePermission(P.CLIENT_WRITE)
  @ApiDataResponse(ClientResponse)
  @ApiOperation({
    summary: 'Изменить клиента; isActive — архив или восстановление',
  })
  async update(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientDto,
  ) {
    return presentClient(access, await this.clients.update(access, id, dto));
  }
}
