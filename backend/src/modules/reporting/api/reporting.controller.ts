import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';

@ApiTags('reporting')
@ApiBearerAuth()
@Controller('reporting')
export class ReportingController {
  @Get('periods')
  @RequirePermission(P.PROJECT_READ)
  @ApiOperation({ summary: 'List reporting periods (stub)' })
  periods() {
    return {
      items: [],
      message: 'Reporting module scaffolded. Period/report CRUD comes later.',
    };
  }
}
