import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import { LaunchProjectUseCase } from '../application/launch-project.use-case';
import { ProjectQueries } from '../application/project-queries';
import { ProjectsService } from '../application/projects.service';
import { ConfirmTeamUseCase } from '../application/confirm-team.use-case';
import { ProjectHistory } from '../application/project-history';
import { LaunchQueue } from '../application/launch-queue';
import { PageQueryDto } from '../../../platform/http/page';
import {
  ConfirmTeamDto,
  ProjectComplexityDto,
  ProjectHistoryQueryDto,
  CreateProjectDto,
  UpdateProjectDto,
  ProjectListDto,
  ProjectStatusDto,
} from './dto/project.dto';
import {
  LaunchQueueItemResponse,
  ResponsibleCandidateResponse,
  ProjectChangeResponse,
  ProjectResponse,
} from './dto/project-response.dto';
import { presentProject } from './project.presenter';
@ApiTags('projects')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProjectsController {
  constructor(
    private readonly queries: ProjectQueries,
    private readonly creating: LaunchProjectUseCase,
    private readonly projects: ProjectsService,
    private readonly team: ConfirmTeamUseCase,
    private readonly history: ProjectHistory,
    private readonly launches: LaunchQueue,
  ) {}
  @Get('project-launches')
  @RequirePermission(P.PROJECT_CREATE)
  @ApiDataResponse(LaunchQueueItemResponse, 'page')
  @ApiOperation({
    summary:
      'Опер. директор: подписанные договоры без проекта («Ожидают запуска») и чего не хватает',
  })
  launchQueue(
    @CurrentAccess() access: AccessContext,
    @Query() query: PageQueryDto,
  ) {
    return this.launches.list(access, query);
  }
  @Get('project-responsibles')
  @RequirePermission(P.PROJECT_LINK_READ)
  @ApiDataResponse(ResponsibleCandidateResponse, 'list')
  @ApiOperation({
    summary:
      'Ответственные проектов, видимых читателю полностью: варианты фильтра реестра',
  })
  responsibles(@CurrentAccess() access: AccessContext) {
    return this.queries.responsibles(access);
  }
  @Get('projects')
  @RequirePermission(P.PROJECT_LINK_READ)
  @ApiDataResponse(ProjectResponse, 'page')
  @ApiOperation({
    summary: 'Проекты: полная карточка, распределение или ссылка для учёта',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProjectListDto,
  ) {
    const page = await this.queries.list(access, query);
    return { ...page, items: page.items.map((p) => presentProject(access, p)) };
  }
  @Get('projects/:id')
  @RequirePermission(P.PROJECT_LINK_READ)
  @ApiDataResponse(ProjectResponse)
  @ApiOperation({ summary: 'Проект с доступными наборами полей' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentProject(access, await this.queries.get(access, id));
  }
  @Post('deals/:id/project')
  @RequirePermission(P.PROJECT_CREATE)
  @ApiDataResponse(ProjectResponse, 'one', 201)
  @ApiOperation({
    summary:
      'Опер. директор: запустить проект из подписанной сделки вручную (повтор после исправления данных)',
  })
  async create(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProjectDto,
  ) {
    return presentProject(access, await this.creating.execute(access, id, dto));
  }
  @Get('projects/:id/responsible-candidates')
  @RequirePermission(P.PROJECT_WRITE)
  @ApiDataResponse(ResponsibleCandidateResponse, 'list')
  @ApiOperation({
    summary:
      'Опер. директор: кого можно назначить ответственным проекта (роль и направление)',
  })
  responsibleCandidates(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.queries.responsibleCandidates(access, id);
  }
  @Patch('projects/:id')
  @RequirePermission(P.PROJECT_WRITE)
  @ApiDataResponse(ProjectResponse)
  @ApiOperation({
    summary: 'Опер. директор: изменить карточку и ответственного проекта',
  })
  async update(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
  ) {
    const { version, ...fields } = dto;
    return presentProject(
      access,
      await this.projects.update(access, id, version, fields),
    );
  }
  @Post('projects/:id/status')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_WRITE)
  @ApiDataResponse(ProjectResponse)
  @ApiOperation({ summary: 'Опер. директор: изменить статус проекта' })
  async status(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProjectStatusDto,
  ) {
    return presentProject(
      access,
      await this.projects.status(access, id, dto.version, dto.status),
    );
  }
  @Post('projects/:id/handover')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_HANDOVER)
  @ApiDataResponse(ProjectResponse)
  @ApiOperation({
    summary: 'Опер. директор: передать проект тимлидам на распределение',
  })
  async handover(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return presentProject(
      access,
      await this.projects.handover(access, id, dto.version),
    );
  }
  @Put('projects/:id/complexity')
  @RequirePermission(P.PROJECT_WRITE)
  @ApiDataResponse(ProjectResponse)
  @ApiOperation({
    summary: 'Опер. директор: оценить сложность проекта с комментарием',
    description:
      'Уровень — из шкалы направления; null возвращает «Не определена». Прежние оценки — в журнале.',
  })
  async complexity(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProjectComplexityDto,
  ) {
    const { version, ...fields } = dto;
    return presentProject(
      access,
      await this.projects.complexity(access, id, version, fields),
    );
  }
  @Post('projects/:id/team/confirm')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_TEAM_WRITE)
  @ApiDataResponse(ProjectResponse)
  @ApiOperation({
    summary: 'Опер. директор: утвердить состав команды',
    description:
      'Решение по каждому кандидату из подбора на этапе договора; без решения кандидат не становится участником.',
  })
  async confirmTeam(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmTeamDto,
  ) {
    const { version, ...decision } = dto;
    return presentProject(
      access,
      await this.team.execute(access, id, version, decision),
    );
  }
  @Get('projects/:id/history')
  @RequirePermission(P.PROJECT_READ)
  @ApiDataResponse(ProjectChangeResponse, 'cursor')
  @ApiOperation({
    summary: 'Журнал проекта: карточка, периоды и назначения, новые первыми',
    description:
      'Только чтение. Назначения — с team.read, пролонгация — с prolongation.read; цены и ставки не входят.',
  })
  historyOf(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProjectHistoryQueryDto,
  ) {
    return this.history.list(access, id, query.after);
  }
}
