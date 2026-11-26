import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('reporting')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('reporting')
export class ReportingController {
  @Get('periods')
  @ApiOperation({ summary: 'List reporting periods (stub)' })
  periods() {
    return {
      items: [],
      message: 'Reporting module scaffolded. Period/report CRUD comes later.',
    };
  }
}
