import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { ProjectQueries } from '../application/project-queries';
import { ProjectScopeService } from '../application/project-scope.service';
import { ProjectVolumesQueryDto, ScopeItemQueryDto } from './dto/project.dto';
import { ScopeAssignmentDto } from './dto/assignment.dto';
import {
  ProjectVolumeResponse,
  ScopeItemResponse,
} from './dto/project-response.dto';
import { ScopeAssignmentResponse } from './dto/assignment-response.dto';
import { presentScopeItem, seesAllScope } from './project.presenter';
@ApiTags('project-scope')
@ApiBearerAuth()
@ApiErrors()
@Controller('projects')
export class ProjectScopeController {
  constructor(
    private readonly queries: ProjectQueries,
    private readonly scope: ProjectScopeService,
  ) {}
  @Get(':id/scope-items')
  @RequirePermission(P.PROJECT_SCOPE_READ)
  @ApiDataResponse(ScopeItemResponse, 'page')
  @ApiOperation({
    summary: 'План и факт по объёмам; исполнитель видит только свои позиции',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: ScopeItemQueryDto,
  ) {
    const project = await this.queries.get(access, id);
    const page = await this.queries.scopeItems(access, id, dto, dto.periodId);
    return {
      ...page,
      items: page.items.map((i) => presentScopeItem(access, i, project)),
    };
  }
  @Get(':id/volumes')
  @RequirePermission(P.PROJECT_SCOPE_READ)
  @ApiDataResponse(ProjectVolumeResponse, 'list')
  @ApiOperation({
    summary:
      'Объёмы по назначениям: план, принято, в работе, остаток и доступное; исполнитель видит свои',
  })
  async volumes(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: ProjectVolumesQueryDto,
  ) {
    const project = await this.queries.get(access, id);
    const all = seesAllScope(access, project);
    // Без всего объёма — только свои строки; без карточки сотрудника — ничего
    if (!all && !access.employeeId) return [];
    return this.queries.volumes(
      access,
      id,
      dto.periodId ?? null,
      all ? null : (access.employeeId ?? null),
    );
  }
  @Put(':id/scope-assignments')
  @RequirePermission(P.PROJECT_SCOPE_ASSIGN)
  @ApiDataResponse(ScopeAssignmentResponse)
  @ApiOperation({
    summary: 'Опер. директор: связать объём с назначением своего проекта',
  })
  assign(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScopeAssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return this.scope.assign(access, id, version, fields);
  }
  @Put(':id/target-scope-assignments')
  @RequirePermission(P.PROJECT_TARGET_ASSIGN)
  @ApiDataResponse(ScopeAssignmentResponse)
  @ApiOperation({ summary: 'Тимлид: распределить объём своему таргетологу' })
  target(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScopeAssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return this.scope.assign(access, id, version, fields, true);
  }
}
