import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { PaymentTermResponse } from './dto/finance-response.dto';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import { PageQueryDto } from '../../../platform/http/page';
import { PaymentTermsService } from '../application/payment-terms.service';
import { CreatePaymentTermDto, PaymentTermDto } from './dto/payment-term.dto';

@ApiTags('employees')
@ApiBearerAuth()
@ApiErrors()
@Controller('employees/:employeeId/payment-terms')
export class PaymentTermsController {
  constructor(private readonly paymentTerms: PaymentTermsService) {}

  @Get()
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary: 'List payment terms of an employee',
    description:
      'Вся история, новые условия сверху. CEO и опер. директор видят условия всех, РОП — только свои: чужие отвечают 404.',
  })
  @ApiDataResponse(PaymentTermResponse, 'page')
  findAll(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.paymentTerms.findAll(access, employeeId, query);
  }

  @Post()
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Set payment terms from a date',
    description:
      'Прежние условия закончатся накануне и останутся в истории. Новые действуют до начала следующих. Если условия с этой даты уже есть — 409 PAYMENT_TERMS_EXIST.',
  })
  @ApiDataResponse(PaymentTermResponse, 'one', 201)
  create(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Body() dto: CreatePaymentTermDto,
  ) {
    return this.paymentTerms.create(access, employeeId, dto);
  }

  @Put(':id')
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Correct a mistake in payment terms',
    description:
      'Заменяет схему и суммы целиком, даты не меняются. Прежние значения остаются в журнале.',
  })
  @ApiDataResponse(PaymentTermResponse)
  correct(
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaymentTermDto,
  ) {
    return this.paymentTerms.correct(employeeId, id, dto);
  }
}
