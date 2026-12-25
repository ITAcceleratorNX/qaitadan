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
import { PageQueryDto } from '../../../platform/http/page';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import {
  ApplicablePaymentTermResponse,
  PaymentTermResponse,
  SavedPaymentTermResponse,
} from './dto/finance-response.dto';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import { PaymentTermsService } from '../application/payment-terms.service';
import {
  PaymentTermDto,
  CreatePaymentTermDto,
  CreatePaymentTermVersionDto,
  ApplicablePaymentTermQueryDto,
  PaymentTermQueryDto,
} from './dto/payment-term.dto';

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
    @Query() query: PaymentTermQueryDto,
  ) {
    return this.paymentTerms.findAll(access, employeeId, query);
  }

  @Get('applicable')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary: 'Resolve the applicable variable payment term',
    description:
      'Выбирает один тариф по специализации, направлению и дате, от наиболее точной области к общей. Для диапазонного тарифа передайте volume; без подходящего тарифа data=null.',
  })
  @ApiDataResponse(ApplicablePaymentTermResponse, 'one', 200, true)
  findApplicable(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query() query: ApplicablePaymentTermQueryDto,
  ) {
    return this.paymentTerms.findApplicable(access, employeeId, query);
  }

  @Get(':id')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiDataResponse(PaymentTermResponse)
  findOne(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.paymentTerms.findOne(access, employeeId, id);
  }

  @Get(':id/history')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiDataResponse(PaymentTermResponse, 'page')
  history(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ) {
    return this.paymentTerms.history(access, employeeId, id, query);
  }

  @Post()
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Set payment terms from a date',
    description:
      'Прежние условия закончатся накануне и останутся в истории. Новые действуют до начала следующих. Если условия с этой даты уже есть — 409 PAYMENT_TERMS_EXIST. Ставка за проект сразу закрепляется в назначениях сотрудника без ставки, если действует на их начало и подходит однозначно (projectRates).',
  })
  @ApiDataResponse(SavedPaymentTermResponse, 'one', 201)
  create(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Body() { idempotencyKey, ...fields }: CreatePaymentTermDto,
  ) {
    return this.paymentTerms.create(access, employeeId, fields, idempotencyKey);
  }

  @Put(':id')
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Correct a payment term with a new version',
    description:
      'Сохраняет прежние условия в истории и создаёт исправленную версию с текущего бизнес-дня, но не ранее следующего дня после начала исходной версии.',
  })
  @ApiDataResponse(SavedPaymentTermResponse)
  correct(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { idempotencyKey, ...fields }: PaymentTermDto,
  ) {
    return this.paymentTerms.correct(
      access,
      employeeId,
      id,
      fields,
      idempotencyKey,
    );
  }

  @Post(':id/versions')
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Create a new payment term version',
    description:
      'Сохраняет новый период той же области оплаты, завершая предыдущую версию накануне. Исходные суммы и снимки начислений сохраняются.',
  })
  @ApiDataResponse(SavedPaymentTermResponse, 'one', 201)
  newVersion(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { idempotencyKey, ...fields }: CreatePaymentTermVersionDto,
  ) {
    return this.paymentTerms.newVersion(
      access,
      employeeId,
      id,
      fields,
      idempotencyKey,
    );
  }
}
