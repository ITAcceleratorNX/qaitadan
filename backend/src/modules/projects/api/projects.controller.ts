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
import { CreateProjectUseCase } from '../application/create-project.use-case';
import { ProjectQueries } from '../application/project-queries';
import { ProjectsService } from '../application/projects.service';
import {
  CreateProjectDto,
  UpdateProjectDto,
  ProjectListDto,
  ProjectStatusDto,
} from './dto/project.dto';
import { ProjectResponse } from './dto/project-response.dto';
import { presentProject } from './project.presenter';
@ApiTags('projects')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProjectsController {
  constructor(
    private readonly queries: ProjectQueries,
    private readonly creating: CreateProjectUseCase,
    private readonly projects: ProjectsService,
  ) {}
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
    summary: 'Опер. директор: создать проект из подписанной сделки',
  })
  async create(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProjectDto,
  ) {
    return presentProject(access, await this.creating.execute(access, id, dto));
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
}
