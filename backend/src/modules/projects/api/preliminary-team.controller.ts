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
import {
  AssignmentDto,
  EndAssignmentDto,
  ReplaceAssignmentDto,
} from './dto/assignment.dto';
import {
  AssignmentResponse,
  PreliminaryTeamResponse,
} from './dto/assignment-response.dto';
import { presentAssignment } from './project.presenter';
import { PreliminaryTeams } from '../application/preliminary-teams';
@ApiTags('preliminary-team')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class PreliminaryTeamController {
  constructor(
    private readonly assignments: AssignmentsService,
    private readonly queries: ProjectQueries,
    private readonly teamsAwaiting: PreliminaryTeams,
  ) {}
  @Get('preliminary-teams')
  @RequirePermission(P.PRELIMINARY_TEAM_READ)
  @ApiDataResponse(PreliminaryTeamResponse, 'page')
  @ApiOperation({
    summary:
      'Сделки на согласовании договора: подбор команды до подписания и число кандидатов',
  })
  teams(@CurrentAccess() access: AccessContext, @Query() dto: PageQueryDto) {
    return this.teamsAwaiting.list(access, dto);
  }
  @Get('deals/:id/assignments')
  @RequirePermission(P.PRELIMINARY_TEAM_READ)
  @ApiDataResponse(AssignmentResponse, 'page')
  @ApiOperation({
    summary: 'Предподбор команды на этапе согласования договора',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: PageQueryDto,
  ) {
    const page = await this.queries.assignments(access, null, id, dto);
    return { ...page, items: page.items.map(presentAssignment) };
  }
  @Post('deals/:id/assignments')
  @RequirePermission(P.PRELIMINARY_TEAM_WRITE)
  @ApiDataResponse(AssignmentResponse, 'one', 201)
  @ApiOperation({ summary: 'Опер. директор: предподбор; version — сделки' })
  async create(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.assignments.preliminary(access, id, version, fields),
    );
  }
  @Post('preliminary-assignments/:id/replace')
  @HttpCode(200)
  @RequirePermission(P.PRELIMINARY_TEAM_WRITE)
  @ApiDataResponse(AssignmentResponse)
  @ApiOperation({
    summary: 'Опер. директор: заменить предподобранного участника',
  })
  async replace(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceAssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.assignments.replace(
        access,
        id,
        version,
        fields,
        P.PRELIMINARY_TEAM_WRITE,
      ),
    );
  }
  @Post('preliminary-assignments/:id/end')
  @HttpCode(200)
  @RequirePermission(P.PRELIMINARY_TEAM_WRITE)
  @ApiDataResponse(AssignmentResponse)
  @ApiOperation({ summary: 'Опер. директор: снять предподобранного участника' })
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
        dto,
        P.PRELIMINARY_TEAM_WRITE,
      ),
    );
  }
}
