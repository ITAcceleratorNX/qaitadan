import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { TaskCommentsService } from '../application/task-comments.service';
import { TaskFilesService } from '../application/task-files.service';
import { TaskTimeline } from '../application/task-timeline';
import { TaskCommentDto, UploadTaskFileDto } from './dto/task.dto';
import {
  TaskCommentResponse,
  TaskFileDownloadResponse,
  TaskFileResponse,
  TaskTimelineEntryResponse,
} from './dto/work-response.dto';

/** Файлы результата и комментарии задачи (ADR-28 В4, D6). */
@ApiTags('tasks')
@ApiBearerAuth()
@ApiErrors()
@Controller('tasks')
export class TaskMaterialsController {
  constructor(
    private readonly files: TaskFilesService,
    private readonly comments: TaskCommentsService,
    private readonly timeline: TaskTimeline,
  ) {}
  @Post(':id/files')
  @RequirePermission(P.TASK_EXECUTE)
  @ApiDataResponse(TaskFileResponse, 'one', 201)
  @ApiOperation({
    summary:
      'Приложить файл результата до сдачи (исполнитель, до 5 МБ); id передаётся в fileIds сдачи',
  })
  upload(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UploadTaskFileDto,
  ) {
    return this.files.upload(access, id, body);
  }
  @Get(':id/files/:fileId')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskFileDownloadResponse)
  @ApiOperation({ summary: 'Скачать файл задачи' })
  download(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ) {
    return this.files.download(access, id, fileId);
  }
  @Get(':id/timeline')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskTimelineEntryResponse, 'list')
  @ApiOperation({
    summary:
      'Лента задачи по времени: переходы с причинами и версиями, комментарии, правки полей',
  })
  timelineOf(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.timeline.list(access, id);
  }
  @Get(':id/comments')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskCommentResponse, 'list')
  @ApiOperation({ summary: 'Комментарии задачи по времени' })
  list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.comments.list(access, id);
  }
  @Post(':id/comments')
  @RequirePermission(P.TASK_READ)
  @ApiDataResponse(TaskCommentResponse, 'one', 201)
  @ApiOperation({ summary: 'Добавить комментарий; статус задачи не меняется' })
  add(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TaskCommentDto,
  ) {
    return this.comments.add(access, id, body.body);
  }
}
