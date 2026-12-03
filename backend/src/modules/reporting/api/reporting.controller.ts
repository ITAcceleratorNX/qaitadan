import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { ReportingPeriodsResponse } from './dto/reporting-response.dto';
import { P, RequirePermission } from '../../../access/policy';

@ApiTags('reporting')
@ApiBearerAuth()
@ApiErrors()
@Controller('reporting')
export class ReportingController {
  @Get('periods')
  @RequirePermission(P.PROJECT_READ)
  @ApiOperation({ summary: 'List reporting periods (stub)' })
  @ApiDataResponse(ReportingPeriodsResponse)
  periods() {
    return {
      items: [],
      message: 'Reporting module scaffolded. Period/report CRUD comes later.',
    };
  }
}
