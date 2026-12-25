import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { CreateTaskUseCase } from '../application/create-task.use-case';
import { TaskActionsService } from '../application/task-actions.service';
import { TaskEditService } from '../application/task-edit.service';
import { ReassignTaskUseCase } from '../application/reassign-task.use-case';
import { TransferTaskUseCase } from '../application/transfer-task.use-case';
import {
  NewTaskDto,
  EditTaskDto,
  ReassignTaskDto,
  AcceptTaskDto,
  SubmitTaskDto,
  SubmitOnBehalfDto,
  TaskReasonDto,
  TaskReworkDto,
  TaskTransferDto,
} from './dto/task.dto';
import {
  TaskResponse,
  TaskAcceptanceResponse,
  DeletedTaskResponse,
} from './dto/work-response.dto';
import { presentTask, presentAcceptance } from './work.presenter';
@ApiTags('tasks')
@ApiBearerAuth()
@ApiErrors()
@Controller('tasks')
export class TasksController {
  constructor(
    private readonly creation: CreateTaskUseCase,
    private readonly actions: TaskActionsService,
    private readonly transfer: TransferTaskUseCase,
    private readonly editing: TaskEditService,
    private readonly reassignment: ReassignTaskUseCase,
  ) {}
  @Post()
  @RequirePermission(P.TASK_CREATE)
  @ApiDataResponse(TaskResponse, 'one', 201)
  @ApiOperation({ summary: 'Поставить задачу по проекту или сделке' })
  async create(
    @CurrentAccess() access: AccessContext,
    @Body() body: NewTaskDto,
  ) {
    return presentTask(access, await this.creation.execute(access, body));
  }
  @Patch(':id')
  @RequirePermission(P.TASK_REVIEW)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({
    summary:
      'Изменить название, описание, срок или план открытой задачи (постановщик)',
  })
  async edit(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditTaskDto,
  ) {
    return presentTask(access, await this.editing.edit(access, id, body));
  }
  @Post(':id/reassign-assignee')
  @HttpCode(200)
  @RequirePermission(P.TASK_CREATE)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({
    summary:
      'Заменить исполнителя незавершённой задачи: статус ASSIGNED, причина в истории',
  })
  async reassignAssignee(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReassignTaskDto,
  ) {
    return presentTask(
      access,
      await this.reassignment.execute(access, id, body),
    );
  }
  @Post(':id/start')
  @HttpCode(200)
  @RequirePermission(P.TASK_EXECUTE)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({
    summary: 'Начать свою задачу или вернуться к ней после доработки',
  })
  async start(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VersionDto,
  ) {
    return presentTask(
      access,
      await this.actions.start(access, id, body.version),
    );
  }
  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission(P.TASK_EXECUTE)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({
    summary:
      'Сдать новую версию результата: описание, ссылки, файлы, количество и длительности',
  })
  async submit(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SubmitTaskDto,
  ) {
    return presentTask(access, await this.actions.submit(access, id, body));
  }
  @Post(':id/submit-on-behalf')
  @HttpCode(200)
  @RequirePermission(P.TASK_REVIEW)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({
    summary: 'Сдать версию за исполнителя без учётной записи',
    description:
      'Только текущий постановщик, основание обязательно, файлы — ссылками. Поставленная задача сначала переходит в работу.',
  })
  async submitOnBehalf(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SubmitOnBehalfDto,
  ) {
    return presentTask(
      access,
      await this.actions.submitOnBehalf(access, id, body),
    );
  }
  @Post(':id/rework')
  @HttpCode(200)
  @RequirePermission(P.TASK_REVIEW)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({ summary: 'Вернуть на доработку как текущий постановщик' })
  async rework(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TaskReworkDto,
  ) {
    return presentTask(
      access,
      await this.actions.review(access, id, body.version, body.comment),
    );
  }
  @Post(':id/accept')
  @HttpCode(200)
  @RequirePermission(P.TASK_REVIEW)
  @ApiDataResponse(TaskAcceptanceResponse)
  @ApiOperation({
    summary:
      'Принять текущую версию результата; объём — её количество, повтор возвращает ту же приёмку',
  })
  async accept(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AcceptTaskDto,
  ) {
    return presentAcceptance(await this.actions.accept(access, id, body));
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermission(P.TASK_CANCEL)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({ summary: 'Отменить начатую задачу с причиной' })
  async cancel(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TaskReasonDto,
  ) {
    return presentTask(
      access,
      await this.actions.cancel(access, id, body.version, body.reason),
    );
  }
  @Delete(':id')
  @HttpCode(200)
  @RequirePermission(P.TASK_DELETE)
  @ApiDataResponse(DeletedTaskResponse)
  @ApiOperation({
    summary: 'Удалить ошибочную неначатую задачу с сохранением аудита',
  })
  remove(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VersionDto,
  ) {
    return this.actions.remove(access, id, body.version);
  }
  @Post(':id/reassign-assigner')
  @HttpCode(200)
  @RequirePermission(P.TASK_REASSIGN)
  @ApiDataResponse(TaskResponse)
  @ApiOperation({
    summary:
      'Передать задачу постановщика, который уволен, отключён или не участвует в проекте',
  })
  async reassign(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TaskTransferDto,
  ) {
    return presentTask(
      access,
      await this.transfer.execute(
        access,
        id,
        body.version,
        body.assignerUserId,
      ),
    );
  }
}
