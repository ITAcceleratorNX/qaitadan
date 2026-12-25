import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { TaskRepository } from '../application/task.repository';
import { TaskOptionsQuery } from '../application/task-options.query';
import { TaskTakeover } from '../application/task-takeover';
import {
  TaskQueryDto,
  TaskHistoryQueryDto,
  TaskOptionsQueryDto,
} from './dto/task.dto';
import {
  TaskResponse,
  TaskCardResponse,
  TaskHistoryResponse,
  TaskAcceptanceResponse,
  TaskSubmissionResponse,
  TaskOptionResponse,
} from './dto/work-response.dto';
import {
  presentTask,
  presentAcceptance,
  presentSubmission,
} from './work.presenter';
@ApiTags('tasks')
@ApiBearerAuth()
@ApiErrors()
@Controller('tasks')
export class TaskQueriesController {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly optionsQuery: TaskOptionsQuery,
    private readonly takeover: TaskTakeover,
  ) {}
  @Get()
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskResponse, 'page')
  @ApiOperation({
    summary: 'Доступные задачи, включая личные без доступа к родителю',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Query() query: TaskQueryDto,
  ) {
    const page = await this.tasks.list(access, query);
    return {
      ...page,
      items: page.items.map((row) => presentTask(access, row)),
    };
  }
  @Get('options')
  @RequirePermission(P.TASK_CREATE)
  @ApiDataResponse(TaskOptionResponse, 'list')
  @ApiOperation({
    summary:
      'Форма постановки: кому можно поставить задачу и доступный объём их распределений',
  })
  options(
    @CurrentAccess() access: AccessContext,
    @Query() dto: TaskOptionsQueryDto,
  ) {
    return this.optionsQuery.options(access, dto);
  }
  @Get(':id')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskCardResponse)
  @ApiOperation({ summary: 'Задача и минимальный контекст' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const task = await this.tasks.get(access, id);
    return {
      ...presentTask(access, task),
      canTakeOver: await this.takeover.offered(access, task),
    };
  }
  @Get(':id/history')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskHistoryResponse, 'cursor')
  @ApiOperation({ summary: 'История статусов задачи' })
  async history(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: TaskHistoryQueryDto,
  ) {
    await this.tasks.get(access, id);
    return this.tasks.history(id, query.limit, query.after);
  }
  @Get(':id/acceptance')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskAcceptanceResponse)
  @ApiOperation({ summary: 'Зафиксированная приёмка задачи' })
  async acceptance(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const task = await this.tasks.get(access, id);
    if (!task.acceptance) throw new DomainError('NOT_FOUND');
    return presentAcceptance(task.acceptance);
  }
  @Get(':id/submissions')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskSubmissionResponse, 'list')
  @ApiOperation({ summary: 'Версии результата задачи, новые сначала' })
  async submissions(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.tasks.get(access, id);
    return (await this.tasks.submissions(id)).map(presentSubmission);
  }
}
