import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../access/auth/jwt-auth.guard';

@ApiTags('finance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('finance')
export class FinanceController {
  @Get('invoices')
  @ApiOperation({ summary: 'List invoices (stub)' })
  invoices() {
    return {
      items: [],
      message: 'Finance invoices scaffolded. Full flow comes later.',
    };
  }

  @Get('payments')
  @ApiOperation({ summary: 'List payments (stub)' })
  payments() {
    return {
      items: [],
      message: 'Finance payments scaffolded. Full flow comes later.',
    };
  }

  @Get('schedule')
  @ApiOperation({ summary: 'List payment schedule items (stub)' })
  schedule() {
    return {
      items: [],
      message: 'Payment schedule scaffolded. Full flow comes later.',
    };
  }

  @Get('accruals')
  @ApiOperation({ summary: 'List employee accruals (stub)' })
  accruals() {
    return {
      items: [],
      message: 'Accruals scaffolded. Manual entry API comes later.',
    };
  }
}
