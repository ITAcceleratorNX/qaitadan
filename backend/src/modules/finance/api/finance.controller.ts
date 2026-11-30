import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';

@ApiTags('finance')
@ApiBearerAuth()
@Controller('finance')
export class FinanceController {
  @Get('invoices')
  @RequirePermission(P.INVOICE_READ)
  @ApiOperation({ summary: 'List invoices (stub)' })
  invoices() {
    return {
      items: [],
      message: 'Finance invoices scaffolded. Full flow comes later.',
    };
  }

  @Get('payments')
  @RequirePermission(P.INVOICE_READ)
  @ApiOperation({ summary: 'List payments (stub)' })
  payments() {
    return {
      items: [],
      message: 'Finance payments scaffolded. Full flow comes later.',
    };
  }

  @Get('schedule')
  @RequirePermission(P.INVOICE_READ)
  @ApiOperation({ summary: 'List payment schedule items (stub)' })
  schedule() {
    return {
      items: [],
      message: 'Payment schedule scaffolded. Full flow comes later.',
    };
  }

  @Get('accruals')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'List employee accruals (stub)' })
  accruals() {
    return {
      items: [],
      message: 'Accruals scaffolded. Manual entry API comes later.',
    };
  }
}
