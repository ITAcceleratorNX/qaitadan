import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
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
import { Omittable } from '../../../platform/http/omittable.decorator';
import {
  ClientLedgerQuery,
  type LedgerFilter,
} from '../application/client-ledger.query';
import {
  InvoiceResponse,
  PaymentResponse,
  ScheduleResponse,
} from './dto/finance-response.dto';
export class LedgerQueryDto extends PageQueryDto implements LedgerFilter {
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
}
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance')
export class FinanceController {
  constructor(private readonly query: ClientLedgerQuery) {}
  @Get('invoices')
  @RequirePermission(P.INVOICE_READ)
  @ApiOperation({ summary: 'Счета клиентов' })
  @ApiDataResponse(InvoiceResponse, 'page')
  invoices(
    @CurrentAccess() access: AccessContext,
    @Query() filter: LedgerQueryDto,
  ) {
    return this.query.invoices(access, filter);
  }
  @Get('payments')
  @RequirePermission(P.INVOICE_READ)
  @ApiOperation({ summary: 'Оплаты клиентов' })
  @ApiDataResponse(PaymentResponse, 'page')
  payments(
    @CurrentAccess() access: AccessContext,
    @Query() filter: LedgerQueryDto,
  ) {
    return this.query.payments(access, filter);
  }
  @Get('schedule')
  @RequirePermission(P.INVOICE_READ)
  @ApiOperation({ summary: 'График оплат клиентов' })
  @ApiDataResponse(ScheduleResponse, 'page')
  schedule(
    @CurrentAccess() access: AccessContext,
    @Query() filter: LedgerQueryDto,
  ) {
    return this.query.schedule(access, filter);
  }
}
