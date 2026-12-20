import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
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
import { VersionDto } from '../../../platform/http/version.dto';
import { TaskShootService } from '../application/task-shoot.service';
import { TaskShootDto } from './dto/event.dto';
import { TaskReasonDto } from './dto/task.dto';
import { EventResponse } from './dto/work-response.dto';
import { presentEvent } from './work.presenter';

/**
 * Выезд задачи (ADR-28 D7). Маршрут требует только видимость задачи или события:
 * постановщика, исполнителя и согласующего проверяет сервис по самой записи.
 */
@ApiTags('tasks')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class TaskShootsController {
  constructor(private readonly shoots: TaskShootService) {}
  @Put('tasks/:id/shoot')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(EventResponse)
  @ApiOperation({
    summary: 'Назначить или перенести выезд задачи',
    description:
      'Постановщик или исполнитель. Перенос и смена согласующего сбрасывают согласование.',
  })
  async schedule(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TaskShootDto,
  ) {
    return presentEvent(access, await this.shoots.schedule(access, id, body));
  }
  @Post('tasks/:id/shoot/cancel')
  @HttpCode(200)
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(EventResponse)
  @ApiOperation({
    summary: 'Отменить выезд задачи с причиной',
    description:
      'Постановщик или исполнитель. Отменённый выезд остаётся в истории, можно назначить новый.',
  })
  async cancel(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TaskReasonDto,
  ) {
    return presentEvent(
      access,
      await this.shoots.cancel(access, id, body.version, body.reason),
    );
  }
  @Post('events/:id/approve-shoot')
  @HttpCode(200)
  @RequirePermission(P.EVENT_READ)
  @ApiDataResponse(EventResponse)
  @ApiOperation({ summary: 'Согласовать выезд: только его согласующий' })
  async approve(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VersionDto,
  ) {
    return presentEvent(
      access,
      await this.shoots.approve(access, id, body.version),
    );
  }
}
