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
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { VersionDto } from '../../../platform/http/version.dto';
import { EventRepository } from '../application/event.repository';
import { EventsService } from '../application/events.service';
import {
  NewEventDto,
  ScheduleEventDto,
  EventQueryDto,
  AddEventParticipantDto,
} from './dto/event.dto';
import { TaskReasonDto } from './dto/task.dto';
import { EventResponse } from './dto/work-response.dto';
import { presentEvent } from './work.presenter';
@ApiTags('events')
@ApiBearerAuth()
@ApiErrors()
@Controller('events')
export class EventsController {
  constructor(
    private readonly events: EventRepository,
    private readonly actions: EventsService,
  ) {}
  @Get()
  @RequirePermission(P.EVENT_READ)
  @ApiDataResponse(EventResponse, 'page')
  @ApiOperation({
    summary: 'Календарь доступных проектов и собственных событий',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Query() query: EventQueryDto,
  ) {
    const page = await this.events.list(access, query);
    return {
      ...page,
      items: page.items.map((row) => presentEvent(access, row)),
    };
  }
  @Get(':id')
  @RequirePermission(P.EVENT_READ)
  @ApiDataResponse(EventResponse)
  @ApiOperation({
    summary: 'Событие и его участники без открытия карточки проекта',
  })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentEvent(access, await this.events.get(access, id));
  }
  @Post()
  @RequirePermission(P.STRATEGY_SESSION_WRITE)
  @ApiDataResponse(EventResponse, 'one', 201)
  @ApiOperation({ summary: 'Предложить дату стратсессии проекта' })
  async create(
    @CurrentAccess() access: AccessContext,
    @Body() body: NewEventDto,
  ) {
    return presentEvent(access, await this.actions.create(access, body));
  }
  @Patch(':id')
  @RequirePermission(P.STRATEGY_SESSION_WRITE)
  @ApiDataResponse(EventResponse)
  @ApiOperation({
    summary: 'Перенести стратсессию и сбросить прежнее согласование',
  })
  async schedule(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ScheduleEventDto,
  ) {
    return presentEvent(
      access,
      await this.actions.schedule(access, id, body.version, body),
    );
  }
  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission(P.STRATEGY_SESSION_WRITE)
  @ApiDataResponse(EventResponse)
  @ApiOperation({ summary: 'Согласовать дату стратсессии' })
  async approve(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VersionDto,
  ) {
    return presentEvent(
      access,
      await this.actions.approve(access, id, body.version),
    );
  }
  @Post(':id/complete')
  @HttpCode(200)
  @RequirePermission(P.STRATEGY_SESSION_WRITE)
  @ApiDataResponse(EventResponse)
  @ApiOperation({ summary: 'Отметить согласованную стратсессию проведённой' })
  async complete(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VersionDto,
  ) {
    return presentEvent(
      access,
      await this.actions.close(access, id, body.version, 'COMPLETED'),
    );
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermission(P.STRATEGY_SESSION_WRITE)
  @ApiDataResponse(EventResponse)
  @ApiOperation({ summary: 'Отменить стратсессию с причиной' })
  async cancel(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TaskReasonDto,
  ) {
    return presentEvent(
      access,
      await this.actions.close(
        access,
        id,
        body.version,
        'CANCELLED',
        body.reason,
      ),
    );
  }
  @Post(':id/participants')
  @HttpCode(200)
  @RequirePermission(P.STRATEGY_SESSION_WRITE)
  @ApiDataResponse(EventResponse)
  @ApiOperation({ summary: 'Добавить участника стратсессии' })
  async participant(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AddEventParticipantDto,
  ) {
    return presentEvent(
      access,
      await this.actions.participant(access, id, body.version, body),
    );
  }
  @Post(':id/participants/:participantId/remove')
  @HttpCode(200)
  @RequirePermission(P.STRATEGY_SESSION_WRITE)
  @ApiDataResponse(EventResponse)
  @ApiOperation({ summary: 'Снять участника незавершённого события' })
  async remove(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('participantId', ParseUUIDPipe) participantId: string,
    @Body() body: VersionDto,
  ) {
    return presentEvent(
      access,
      await this.actions.participant(access, id, body.version, participantId),
    );
  }
}
