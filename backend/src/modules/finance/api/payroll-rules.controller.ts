import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
import { PayrollRulesQuery } from '../application/payroll-rules-query';
import { PayrollRulesService } from '../application/payroll-rules.service';
import {
  CreatePayrollRulesDto,
  EffectivePayrollRulesResponse,
  PayrollRulesListQueryDto,
  PayrollRulesMonthQueryDto,
  PayrollRulesVersionResponse,
  PublishPayrollRulesDto,
  UpdatePayrollRulesDto,
} from './dto/payroll-rules.dto';

@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/payroll-rules')
export class PayrollRulesController {
  constructor(
    private readonly query: PayrollRulesQuery,
    private readonly rules: PayrollRulesService,
  ) {}

  @Get()
  @RequirePermission(P.FINANCE_PARAMETERS_READ)
  @ApiOperation({ summary: 'Версии правил зарплаты направления' })
  @ApiDataResponse(PayrollRulesVersionResponse, 'page')
  list(
    @CurrentAccess() access: AccessContext,
    @Query() filter: PayrollRulesListQueryDto,
  ) {
    return this.query.list(access, filter);
  }

  @Get('effective')
  @RequirePermission(P.FINANCE_PARAMETERS_READ)
  @ApiOperation({ summary: 'Правила зарплаты месяца и черновик направления' })
  @ApiDataResponse(EffectivePayrollRulesResponse)
  effective(
    @CurrentAccess() access: AccessContext,
    @Query() { directionId, month }: PayrollRulesMonthQueryDto,
  ) {
    return this.query.effective(access, directionId, month);
  }

  @Post()
  @RequirePermission(P.FINANCE_PARAMETERS_WRITE)
  @ApiOperation({ summary: 'Создать черновик правил зарплаты' })
  @ApiDataResponse(PayrollRulesVersionResponse, 'one', 201)
  create(
    @CurrentAccess() access: AccessContext,
    @Body() body: CreatePayrollRulesDto,
  ) {
    const { directionId, idempotencyKey, ...draft } = body;
    return this.rules.create(access, directionId, draft, idempotencyKey);
  }

  @Put(':id')
  @RequirePermission(P.FINANCE_PARAMETERS_WRITE)
  @ApiOperation({ summary: 'Изменить черновик правил зарплаты' })
  @ApiDataResponse(PayrollRulesVersionResponse)
  update(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { version, ...draft }: UpdatePayrollRulesDto,
  ) {
    return this.rules.update(access, id, version, draft);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermission(P.FINANCE_PARAMETERS_ACTIVATE)
  @ApiOperation({
    summary: 'Опубликовать правила зарплаты с выбранного месяца',
  })
  @ApiDataResponse(PayrollRulesVersionResponse)
  publish(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { idempotencyKey, ...command }: PublishPayrollRulesDto,
  ) {
    return this.rules.publish(access, id, command, idempotencyKey);
  }
}
