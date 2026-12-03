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
import { PageQueryDto } from '../../../platform/http/page';
import { ProjectQueries } from '../application/project-queries';
import { ProjectPeriodsService } from '../application/project-periods.service';
import { PeriodDatesDto, ProlongationDto } from './dto/project.dto';
import {
  ProjectPeriodResponse,
  ProlongationResponse,
} from './dto/project-response.dto';
import { presentPeriod } from './project.presenter';
@ApiTags('project-periods')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProjectPeriodsController {
  constructor(
    private readonly queries: ProjectQueries,
    private readonly periods: ProjectPeriodsService,
  ) {}
  @Get('projects/:id/periods')
  @RequirePermission(P.PROJECT_SCOPE_READ)
  @ApiDataResponse(ProjectPeriodResponse, 'page')
  @ApiOperation({ summary: 'Периоды проекта, условия и доступные объёмы' })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ) {
    const project = await this.queries.get(access, id);
    const page = await this.queries.periods(access, id, query);
    return {
      ...page,
      items: page.items.map((p) => presentPeriod(access, p, project)),
    };
  }
  @Get('project-periods/:id')
  @RequirePermission(P.PROJECT_SCOPE_READ)
  @ApiDataResponse(ProjectPeriodResponse)
  @ApiOperation({ summary: 'Период проекта с доступным набором полей' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { period, project } = await this.queries.period(access, id);
    return presentPeriod(access, period, project);
  }
  @Patch('project-periods/:id')
  @RequirePermission(P.PROJECT_PERIOD_WRITE)
  @ApiDataResponse(ProjectPeriodResponse)
  @ApiOperation({
    summary: 'Ответственный за проект: исправить даты периода с аудитом',
  })
  async dates(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PeriodDatesDto,
  ) {
    const { period, project } = await this.periods.update(
      access,
      id,
      dto.version,
      { startsOn: dto.startsOn, endsOn: dto.endsOn },
    );
    return presentPeriod(access, period, project);
  }
  @Post('project-periods/:id/prolongation')
  @HttpCode(200)
  @RequirePermission(P.PROLONGATION_WRITE)
  @ApiDataResponse(ProlongationResponse)
  @ApiOperation({
    summary: 'Ответственный направления: итог пролонгации и следующий период',
  })
  async prolong(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProlongationDto,
  ) {
    const { version, ...fields } = dto;
    const { period, nextPeriod, project } = await this.periods.prolong(
      access,
      id,
      version,
      fields,
    );
    return {
      period: presentPeriod(access, period, project),
      nextPeriod: nextPeriod && presentPeriod(access, nextPeriod, project),
    };
  }
}
