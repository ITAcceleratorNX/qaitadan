import { Controller, Get, Query } from '@nestjs/common';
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
import { AnalyticsService } from '../application/analytics.service';
import {
  AnalyticsOverviewResponse,
  AnalyticsQueryDto,
} from './dto/analytics.dto';

@ApiTags('analytics')
@ApiBearerAuth()
@ApiErrors()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiDataResponse(AnalyticsOverviewResponse)
  @ApiOperation({
    summary:
      'Управленческий обзор: продажи, проекты, команда, финансы и пролонгация в области прав',
  })
  overview(
    @CurrentAccess() access: AccessContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analytics.overview(access, query);
  }
}
