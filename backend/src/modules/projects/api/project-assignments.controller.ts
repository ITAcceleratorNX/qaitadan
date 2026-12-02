import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
import { PageQueryDto } from '../../../platform/http/page';
import { AssignmentsService } from '../application/assignments.service';
import { ProjectQueries } from '../application/project-queries';
import { AssignmentDto, EndAssignmentDto } from './dto/assignment.dto';
import { AssignmentResponse } from './dto/assignment-response.dto';
import { presentAssignment } from './project.presenter';
@ApiTags('project-team')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProjectAssignmentsController {
  constructor(
    private readonly assignments: AssignmentsService,
    private readonly queries: ProjectQueries,
  ) {}
  @Get('projects/:id/assignments')
  @RequirePermission(P.TEAM_READ)
  @ApiDataResponse(AssignmentResponse, 'page')
  @ApiOperation({
    summary: 'Команда проекта с историей назначений, без ставок',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: PageQueryDto,
  ) {
    const page = await this.queries.assignments(access, id, null, dto);
    return { ...page, items: page.items.map(presentAssignment) };
  }
  @Post('projects/:id/assignments')
  @RequirePermission(P.PROJECT_TEAM_WRITE)
  @ApiDataResponse(AssignmentResponse, 'one', 201)
  @ApiOperation({
    summary: 'Опер. директор: назначить участника; version — проекта',
  })
  async create(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.assignments.create(access, id, version, fields),
    );
  }
  @Post('projects/:id/target-assignments')
  @RequirePermission(P.PROJECT_TARGET_ASSIGN)
  @ApiDataResponse(AssignmentResponse, 'one', 201)
  @ApiOperation({
    summary: 'Тимлид: взять переданный проект и назначить своего таргетолога',
  })
  async target(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.assignments.create(access, id, version, fields, true),
    );
  }
  @Post('project-assignments/:id/replace')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_TEAM_WRITE)
  @ApiDataResponse(AssignmentResponse)
  @ApiOperation({
    summary: 'Опер. директор: заменить участника, сохранив прежнее назначение',
  })
  async replace(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.assignments.replace(
        access,
        id,
        version,
        fields,
        P.PROJECT_TEAM_WRITE,
      ),
    );
  }
  @Post('project-assignments/:id/replace-target')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_TARGET_ASSIGN)
  @ApiDataResponse(AssignmentResponse)
  @ApiOperation({ summary: 'Тимлид: заменить только своего таргетолога' })
  async replaceTarget(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.assignments.replace(
        access,
        id,
        version,
        fields,
        P.PROJECT_TARGET_ASSIGN,
      ),
    );
  }
  @Post('project-assignments/:id/end')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_TEAM_WRITE)
  @ApiDataResponse(AssignmentResponse)
  @ApiOperation({ summary: 'Опер. директор: закрыть назначение с причиной' })
  async end(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EndAssignmentDto,
  ) {
    return presentAssignment(
      await this.assignments.end(
        access,
        id,
        dto.version,
        dto.endsOn,
        dto.reason,
        P.PROJECT_TEAM_WRITE,
      ),
    );
  }
  @Post('project-assignments/:id/end-target')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_TARGET_ASSIGN)
  @ApiDataResponse(AssignmentResponse)
  @ApiOperation({
    summary: 'Тимлид: снять своего таргетолога, сохранив историю',
  })
  async endTarget(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EndAssignmentDto,
  ) {
    return presentAssignment(
      await this.assignments.end(
        access,
        id,
        dto.version,
        dto.endsOn,
        dto.reason,
        P.PROJECT_TARGET_ASSIGN,
      ),
    );
  }
}
