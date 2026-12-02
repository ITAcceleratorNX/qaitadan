import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
import { ChannelsService } from '../application/channels.service';
import { ChannelPathDto, PutChannelDto } from './dto/channel.dto';
import { ChannelResponse } from './dto/work-response.dto';
import { presentChannel } from './work.presenter';
@ApiTags('communication-channels')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}
  @Get('projects/:id/communication-channels')
  @RequirePermission(P.PROJECT_READ)
  @ApiDataResponse(ChannelResponse, 'page')
  @ApiOperation({ summary: 'Ссылки на чаты доступного проекта' })
  async project(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const items = (await this.channels.list(access, { projectId: id })).map(
      presentChannel,
    );
    return { items, meta: { page: 1, limit: 3, total: items.length } };
  }
  @Get('deals/:id/communication-channels')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(ChannelResponse, 'page')
  @ApiOperation({ summary: 'Ссылки на чаты доступной сделки' })
  async deal(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const items = (await this.channels.list(access, { dealId: id })).map(
      presentChannel,
    );
    return { items, meta: { page: 1, limit: 3, total: items.length } };
  }
  @Put('projects/:id/communication-channels/:provider')
  @RequirePermission(P.PROJECT_WRITE)
  @ApiDataResponse(ChannelResponse)
  @ApiOperation({
    summary: 'Сохранить ссылку проекта без интеграции с мессенджером',
  })
  async projectPut(
    @CurrentAccess() access: AccessContext,
    @Param() path: ChannelPathDto,
    @Body() body: PutChannelDto,
  ) {
    return presentChannel(
      await this.channels.put(
        access,
        { projectId: path.id },
        path.provider,
        body.version,
        body,
      ),
    );
  }
  @Put('deals/:id/communication-channels/:provider')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ChannelResponse)
  @ApiOperation({ summary: 'Сохранить ссылку своей сделки' })
  async dealPut(
    @CurrentAccess() access: AccessContext,
    @Param() path: ChannelPathDto,
    @Body() body: PutChannelDto,
  ) {
    return presentChannel(
      await this.channels.put(
        access,
        { dealId: path.id },
        path.provider,
        body.version,
        body,
      ),
    );
  }
}
