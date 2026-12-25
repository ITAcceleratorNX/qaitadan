import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
import { AssignmentsService } from '../application/assignments.service';
import { ProjectQueries } from '../application/project-queries';
import { TeamCandidates } from '../application/team-candidates';
import { TeamRequestsService } from '../application/team-requests.service';
import { TeamCandidatesQueryDto, TeamQueryDto } from './dto/project.dto';
import {
  AssignmentDto,
  EndAssignmentDto,
  PaymentTermChoiceDto,
  ReplaceAssignmentDto,
  TransferAssignmentDto,
} from './dto/assignment.dto';
import {
  AssignmentResponse,
  TeamAssignmentResponse,
  TeamCandidateResponse,
  TransferResultResponse,
} from './dto/assignment-response.dto';
import {
  presentAssignment,
  presentReadiness,
  presentTeamAssignment,
  presentTransfer,
} from './project.presenter';
@ApiTags('project-team')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProjectAssignmentsController {
  constructor(
    private readonly assignments: AssignmentsService,
    private readonly requests: TeamRequestsService,
    private readonly queries: ProjectQueries,
    private readonly candidates: TeamCandidates,
  ) {}
  @Get('projects/:id/candidates')
  @RequirePermission(P.PROJECT_TEAM_WRITE)
  @ApiDataResponse(TeamCandidateResponse, 'page')
  @ApiOperation({
    summary:
      'Опер. директор: доступные специалисты для роли, их текущие проекты и норматив',
  })
  teamCandidates(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: TeamCandidatesQueryDto,
  ) {
    return this.candidates.list(access, id, dto.projectRoleId, dto);
  }
  @Get('projects/:id/target-candidates')
  @RequirePermission(P.PROJECT_TARGET_ASSIGN)
  @ApiDataResponse(TeamCandidateResponse, 'page')
  @ApiOperation({
    summary: 'Тимлид: таргетологи своей команды для переданного проекта',
  })
  targetCandidates(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: TeamCandidatesQueryDto,
  ) {
    return this.candidates.list(access, id, dto.projectRoleId, dto, true);
  }
  @Get('projects/:id/assignments')
  @RequirePermission(P.TEAM_READ)
  @ApiDataResponse(TeamAssignmentResponse, 'page')
  @ApiOperation({
    summary:
      'Команда проекта с историей назначений; условия оплаты — только при compensation.read',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: TeamQueryDto,
  ) {
    const { terms, readiness, today, ...page } = await this.queries.team(
      access,
      id,
      dto,
      dto.periodId,
    );
    return {
      ...page,
      items: page.items.map((row) => ({
        ...presentTeamAssignment(row, terms, today),
        payroll: presentReadiness(readiness.get(row.id), terms !== null),
      })),
    };
  }
  @Put('project-assignments/:id/payment-term')
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiDataResponse(AssignmentResponse)
  @ApiOperation({
    summary:
      'Опер. директор: выбрать условия оплаты участника (базовые или ручная ставка назначения) с даты',
  })
  async paymentTerm(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaymentTermChoiceDto,
  ) {
    const { version, ...choice } = dto;
    return presentAssignment(
      await this.requests.chooseTerm(access, id, version, {
        ...choice,
        paymentTermId: choice.paymentTermId ?? null,
      }),
    );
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
      await this.requests.create(access, id, version, fields),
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
      await this.requests.create(access, id, version, fields, true),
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
    @Body() dto: ReplaceAssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.requests.replace(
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
    @Body() dto: ReplaceAssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentAssignment(
      await this.requests.replace(
        access,
        id,
        version,
        fields,
        P.PROJECT_TARGET_ASSIGN,
      ),
    );
  }
  @Post('project-assignments/:id/transfer')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_TEAM_WRITE)
  @ApiDataResponse(TransferResultResponse)
  @ApiOperation({
    summary: 'Передать участие с даты: вся доля или её часть, с причиной',
    description:
      'Одна транзакция: прежнее назначение закрывается накануне даты, остаток доли остаётся за прежним исполнителем. Передаваемая часть сохраняет исходную ставку. Повтор с тем же idempotencyKey возвращает прежний результат.',
  })
  async transfer(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferAssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentTransfer(
      await this.assignments.transfer(
        access,
        id,
        version,
        fields,
        P.PROJECT_TEAM_WRITE,
      ),
    );
  }
  @Post('project-assignments/:id/transfer-target')
  @HttpCode(200)
  @RequirePermission(P.PROJECT_TARGET_ASSIGN)
  @ApiDataResponse(TransferResultResponse)
  @ApiOperation({
    summary:
      'Тимлид: передать участие своего таргетолога другому из своей команды',
  })
  async transferTarget(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferAssignmentDto,
  ) {
    const { version, ...fields } = dto;
    return presentTransfer(
      await this.assignments.transfer(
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
        dto,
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
        dto,
        P.PROJECT_TARGET_ASSIGN,
      ),
    );
  }
}
