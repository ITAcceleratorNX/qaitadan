import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import type { ProductionCostsFilter } from '../../application/production-costs';
import type { BreakdownFilter } from '../../application/adwave-economics-breakdown';
import { REFRESH_STATES } from '../../application/adwave-payroll-refresh-query';
import type { AccrualSummaryFilter } from '../../application/finance-query';
import type { ProjectEconomicsFilter } from '../../application/project-economics.service';
import {
  COST_COMPONENTS,
  type CostComponent,
} from '../../domain/production-economics';
import {
  LateAdjustmentsResponse,
  ProductionFactResponse,
  ProductionKnownResponse,
  ProductionMonthResponse,
  ProductionPlanResponse,
  ProductionReasonResponse,
} from './production-values.dto';

const ARTICLES = ['FOT', 'CONTRACTORS'] as const;
const COST_KINDS = ['PART', 'SALARY', 'ADJUSTMENT'] as const;
const NULLABLE = { type: String, nullable: true } as const;

export class ProjectEconomicsQueryDto
  extends PageQueryDto
  implements ProjectEconomicsFilter
{
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
}
export class BreakdownQueryDto extends PageQueryDto implements BreakdownFilter {
  @ApiPropertyOptional({ enum: COST_KINDS })
  @Omittable()
  @IsIn(COST_KINDS)
  kind?: (typeof COST_KINDS)[number];
  @ApiPropertyOptional() @Omittable() @IsUUID() employeeId?: string;
  @ApiPropertyOptional({
    description: 'Версия расчёта; недействующая — ADWAVE_PAYROLL_CONFLICT',
  })
  @Omittable()
  @IsUUID()
  runId?: string;
}
export class ProductionCostsQueryDto
  extends PageQueryDto
  implements ProductionCostsFilter
{
  @ApiPropertyOptional({ enum: ARTICLES })
  @Omittable()
  @IsIn(ARTICLES)
  article?: (typeof ARTICLES)[number];
  @ApiPropertyOptional({ enum: COST_COMPONENTS })
  @Omittable()
  @IsIn(COST_COMPONENTS)
  component?: CostComponent;
  @ApiPropertyOptional({
    description:
      'Версия карточки или строки отчёта; другая — FINANCE_REPORT_CHANGED',
  })
  @Omittable()
  @Matches(/^[0-9a-f]{32}$/)
  version?: string;
}
export class AccrualSummaryQueryDto
  extends PageQueryDto
  implements AccrualSummaryFilter
{
  @ApiPropertyOptional({ example: '2027-01-01' })
  @Omittable()
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  monthFrom?: string;
  @ApiPropertyOptional({ example: '2027-12-01' })
  @Omittable()
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  monthTo?: string;
}

class PlanProfileResponse {
  @ApiProperty() taxRate!: string;
  @ApiProperty() plannedProjectsCount!: string;
  @ApiProperty() avgAgencyCheck!: string;
  @ApiProperty() adminExpensesTotal!: string;
}
class PlanResponse {
  @ApiProperty() calculationId!: string;
  @ApiProperty() parameterSetId!: string;
  @ApiProperty() checkAmount!: string;
  @ApiProperty() fotTotal!: string;
  @ApiProperty() taxAmount!: string;
  @ApiProperty() adminShare!: string;
  @ApiProperty({ description: 'Себестоимость с налогом' }) costTotal!: string;
  @ApiProperty() margin!: string;
  @ApiProperty({ type: String, nullable: true }) marginPct!: string | null;
  @ApiProperty({
    type: PlanProfileResponse,
    description:
      'Версия профиля плана: по ней же считаются налог и адм. доля факта',
  })
  profile!: PlanProfileResponse;
}
class ActualResponse {
  @ApiProperty({ enum: ['CALCULATED', 'NOT_CALCULATED'] }) status!: string;
  @ApiPropertyOptional({
    enum: [
      'CHECK_MISSING',
      'PARAMETERS_MISSING',
      'SALARY_BASE_MISSING',
      'LINES_NEED_REVIEW',
      'MONTH_NOT_CALCULATED',
      'SALARY_SPLIT_RULE_MISSING',
      'ADJUSTMENT_PERIOD_AMBIGUOUS',
      'ROLE_NOT_CALCULATED',
      'ADMIN_BASE_MISSING',
      'ADMIN_SALARY_SPLIT_MISSING',
      'PERIOD_UNKNOWN',
      'COSTS_MISSING',
    ],
    isArray: true,
    description: 'Почему посчитано не всё',
  })
  reasons?: string[];
  @ApiPropertyOptional({ description: 'ФОТ по подтверждённым строкам' })
  fotApproved?: string;
  @ApiPropertyOptional({ description: 'ФОТ по предварительным строкам' })
  fotPreliminary?: string;
  @ApiPropertyOptional({ description: 'Распределённый оклад' })
  salaryShare?: string;
  @ApiPropertyOptional({
    ...NULLABLE,
    description: 'null — есть пропуски; известная часть — fotKnown',
  })
  fotTotal?: string | null;
  @ApiPropertyOptional({ description: 'Сумма известных строк ФОТ (AdWave)' })
  fotKnown?: string;
  @ApiPropertyOptional(NULLABLE) taxAmount?: string | null;
  @ApiPropertyOptional(NULLABLE) adminShare?: string | null;
  @ApiPropertyOptional({
    ...NULLABLE,
    description: 'Себестоимость с налогом: ФОТ + налог + адм. доля',
  })
  costTotal?: string | null;
  @ApiPropertyOptional({
    ...NULLABLE,
    description: 'Модельная маржа, не прибыль',
  })
  margin?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  marginPct?: string | null;
}
class DeviationResponse {
  @ApiProperty(NULLABLE) fotTotal!: string | null;
  @ApiProperty(NULLABLE) taxAmount!: string | null;
  @ApiProperty(NULLABLE) adminShare!: string | null;
  @ApiProperty(NULLABLE) costTotal!: string | null;
  @ApiProperty(NULLABLE) margin!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: 'Разница маржинальности, процентные пункты',
  })
  marginPoints!: string | null;
}
class EconomicsRunResponse {
  @ApiProperty() runId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ enum: REFRESH_STATES }) state!: string;
  @ApiProperty(NULLABLE) statementId!: string | null;
  @ApiProperty(NULLABLE) statementStatus!: string | null;
}
class EconomicsProblemResponse {
  @ApiProperty() code!: string;
  @ApiPropertyOptional({ format: 'date' }) month?: string;
  @ApiPropertyOptional({ description: 'Код пропуска расчёта 2.2' })
  issue?: string;
  @ApiPropertyOptional() employeeId?: string;
  @ApiPropertyOptional(NULLABLE) employeeName?: string | null;
  @ApiPropertyOptional() assignmentId?: string;
}
class AdwaveEconomicsResponse {
  @ApiProperty({ enum: REFRESH_STATES }) freshness!: string;
  @ApiProperty({ ...NULLABLE, format: 'date-time' }) updatedAt!: string | null;
  @ApiProperty({ type: [EconomicsRunResponse] }) runs!: EconomicsRunResponse[];
  @ApiProperty({ enum: ['CONTRACT', 'PERIOD_FACTS'], nullable: true })
  checkSource!: string | null;
  @ApiProperty({
    enum: ['PLAN', 'PARAMETERS'],
    nullable: true,
    description:
      'Откуда ставка налога и адм. база: план или профиль на дату начала периода',
  })
  profileSource!: string | null;
  @ApiProperty(NULLABLE) parameterSetId!: string | null;
  @ApiProperty({ type: [EconomicsProblemResponse] })
  problems!: EconomicsProblemResponse[];
  @ApiProperty({
    description: 'Все строки ФОТ, включая доли окладов, подтверждены',
  })
  confirmed!: boolean;
  @ApiProperty({ ...NULLABLE, description: 'Возврат клиенту, отдельно от ФОТ' })
  refundKzt!: string | null;
}
class ProductionProblemResponse extends ProductionReasonResponse {
  @ApiPropertyOptional() employeeId?: string;
  @ApiPropertyOptional(NULLABLE) employeeName?: string | null;
  @ApiPropertyOptional() assignmentId?: string;
}
class ProductionMonthStatusResponse {
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({
    enum: enumCodes('accrualPeriodStatus'),
    nullable: true,
    description: 'null — месяц ещё не рассчитывался',
  })
  status!: string | null;
}
class ProductionEconomicsResponse {
  @ApiProperty({ description: 'Одинакова в карточке, сводке и Excel' })
  version!: string;
  @ApiProperty({
    enum: REFRESH_STATES,
    description: 'STALE — условия или команда изменились после расчёта',
  })
  freshness!: string;
  @ApiProperty({ ...NULLABLE, format: 'date-time' }) updatedAt!: string | null;
  @ApiProperty() complete!: boolean;
  @ApiProperty() fact!: ProductionFactResponse;
  @ApiProperty({ type: ProductionPlanResponse, nullable: true })
  plan!: ProductionPlanResponse | null;
  @ApiProperty({ type: ProductionPlanResponse, nullable: true })
  deviation!: ProductionPlanResponse | null;
  @ApiProperty() known!: ProductionKnownResponse;
  @ApiProperty({
    ...NULLABLE,
    description: 'Премии и комиссии: показаны отдельно, в расходы не входят',
  })
  bonuses!: string | null;
  @ApiProperty({ type: LateAdjustmentsResponse, nullable: true })
  lateAdjustments!: LateAdjustmentsResponse | null;
  @ApiProperty({ type: [ProductionMonthResponse] })
  byMonth!: ProductionMonthResponse[];
  @ApiProperty({ type: [ProductionMonthStatusResponse] })
  months!: ProductionMonthStatusResponse[];
  @ApiProperty({ enum: ['PLAN', 'PARAMETERS'], nullable: true })
  profileSource!: string | null;
  @ApiProperty(NULLABLE) parameterSetId!: string | null;
  @ApiProperty({ type: PlanProfileResponse, nullable: true })
  profile!: PlanProfileResponse | null;
  @ApiProperty({ type: [ProductionProblemResponse] })
  problems!: ProductionProblemResponse[];
}
export class ProjectEconomicsResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() seqNo!: number;
  @ApiProperty() startsOn!: string;
  @ApiProperty() endsOn!: string;
  @ApiProperty({ enum: ['KZT'] }) currency!: string;
  @ApiProperty({ type: PlanResponse, nullable: true })
  plan!: PlanResponse | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Договорный чек, KZT',
  })
  checkKzt!: string | null;
  @ApiProperty({ type: ActualResponse }) actual!: ActualResponse;
  @ApiProperty({ type: DeviationResponse, nullable: true })
  deviation!: DeviationResponse | null;
  @ApiProperty({
    type: AdwaveEconomicsResponse,
    nullable: true,
    description: 'Только направление с оплатой AdWave',
  })
  adwave!: AdwaveEconomicsResponse | null;
  @ApiProperty({
    type: ProductionEconomicsResponse,
    nullable: true,
    description: 'Статьи ТЗ 3.4; null — направление с оплатой AdWave',
  })
  production!: ProductionEconomicsResponse | null;
}
export class AccrualSummaryResponse {
  @ApiProperty() accrualMonth!: string;
  @ApiProperty({ type: String, nullable: true }) directionId!: string | null;
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() count!: number;
  @ApiProperty() amountKzt!: string;
}

class BreakdownComponentResponse {
  @ApiProperty() code!: string;
  @ApiProperty(NULLABLE) amount!: string | null;
  @ApiProperty(NULLABLE) base!: string | null;
  @ApiProperty(NULLABLE) coefficient!: string | null;
  @ApiProperty(NULLABLE) zeroReason!: string | null;
}
class BreakdownSalaryResponse {
  @ApiProperty({ description: 'Месячный оклад целиком' }) amount!: string;
  @ApiProperty({ description: 'Норматив проектов: делитель' })
  plannedProjects!: number;
  @ApiProperty({ description: 'Фактическое число проектов месяца' })
  projectCount!: number;
}
class BreakdownAdjustmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['ADJUSTMENT', 'PENALTY'] }) kind!: string;
  @ApiProperty() reason!: string;
  @ApiProperty(NULLABLE) sourceStatementId!: string | null;
}
class BreakdownSourceResponse {
  @ApiProperty() statementId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
}
class BreakdownRowResponse {
  @ApiProperty({ enum: COST_KINDS }) kind!: string;
  @ApiProperty({ enum: ['ADDED', 'REMOVED', 'CHANGED', 'SAME'] })
  change!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty(NULLABLE) roleCode!: string | null;
  @ApiProperty(NULLABLE) roleName!: string | null;
  @ApiProperty(NULLABLE) assignmentId!: string | null;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty(NULLABLE) from!: string | null;
  @ApiProperty(NULLABLE) to!: string | null;
  @ApiProperty({ type: Number, nullable: true }) days!: number | null;
  @ApiProperty({ type: Number, nullable: true }) periodDays!: number | null;
  @ApiProperty(NULLABLE) sharePercent!: string | null;
  @ApiProperty(NULLABLE) rateGrade!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Сумма за полный период' })
  fullAmount!: string | null;
  @ApiProperty({ type: [BreakdownComponentResponse] })
  components!: BreakdownComponentResponse[];
  @ApiProperty({ type: BreakdownSalaryResponse, nullable: true })
  salary!: BreakdownSalaryResponse | null;
  @ApiProperty({ type: BreakdownAdjustmentResponse, nullable: true })
  adjustment!: BreakdownAdjustmentResponse | null;
  @ApiProperty({
    type: BreakdownSourceResponse,
    nullable: true,
    description: 'Перенос: ведомость месяца, где находится исходная часть',
  })
  carriedFrom!: BreakdownSourceResponse | null;
  @ApiProperty({ description: 'Утверждено или закреплено; иначе — черновик' })
  confirmed!: boolean;
  @ApiProperty(NULLABLE) runId!: string | null;
  @ApiProperty({ type: Number, nullable: true }) runVersion!: number | null;
  @ApiProperty(NULLABLE) statementId!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'null — прежнего расчёта нет' })
  before!: string | null;
  @ApiProperty() amount!: string;
  @ApiProperty(NULLABLE) delta!: string | null;
}
class BreakdownMetaResponse {
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}
export class EconomicsBreakdownResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty({ description: 'Сумма всей выборки, а не страницы' })
  total!: string;
  @ApiProperty({ description: 'Изменение всей выборки к прежнему расчёту' })
  totalDelta!: string;
  @ApiProperty() complete!: boolean;
  @ApiProperty({ type: [BreakdownRowResponse] }) items!: BreakdownRowResponse[];
  @ApiProperty({ type: BreakdownMetaResponse }) meta!: BreakdownMetaResponse;
}

class CostRoleResponse {
  @ApiProperty(NULLABLE) roleId!: string | null;
  @ApiProperty(NULLABLE) roleName!: string | null;
  @ApiProperty(NULLABLE) plan!: string | null;
  @ApiProperty() fact!: string;
  @ApiProperty(NULLABLE) deviation!: string | null;
}
class CostComponentResponse {
  @ApiProperty({ enum: ARTICLES }) article!: string;
  @ApiProperty({ enum: COST_COMPONENTS }) component!: string;
  @ApiProperty() count!: number;
  @ApiProperty() confirmed!: string;
  @ApiProperty() preliminary!: string;
  @ApiProperty() amount!: string;
}
class CostSalaryResponse {
  @ApiProperty({ description: 'Месячный оклад целиком' }) amount!: string;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Норматив проектов: делитель',
  })
  plannedProjects!: number | null;
}
class CostLineResponse {
  @ApiProperty() accrualId!: string;
  @ApiProperty() accrualVersion!: number;
  @ApiProperty({ enum: ARTICLES }) article!: string;
  @ApiProperty({ enum: COST_COMPONENTS }) component!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty(NULLABLE) roleName!: string | null;
  @ApiProperty(NULLABLE) assignmentId!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Задача с принятой работой' })
  taskId!: string | null;
  @ApiProperty(NULLABLE) quantity!: string | null;
  @ApiProperty(NULLABLE) unitRate!: string | null;
  @ApiProperty(NULLABLE) comment!: string | null;
  @ApiProperty({ format: 'date', description: 'Месяц работы' }) month!: string;
  @ApiProperty({ format: 'date', description: 'Месяц начисления' })
  registeredMonth!: string;
  @ApiProperty({ format: 'date-time' }) registeredAt!: string;
  @ApiProperty({ enum: enumCodes('accrualPeriodStatus'), nullable: true })
  monthStatus!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Исходная часть поправки' })
  adjustsAccrualId!: string | null;
  @ApiProperty({ description: 'Сумма периода со знаком' }) amount!: string;
  @ApiProperty({ description: 'Сумма исходной строки целиком' })
  sourceAmount!: string;
  @ApiProperty() marginEffect!: string;
  @ApiProperty() confirmed!: boolean;
  @ApiProperty({
    enum: [
      'SHARED_MONTH',
      'ADMIN_EXPENSES',
      'ADMIN_SPLIT_MISSING',
      'BONUS_RULE_MISSING',
      'PERIOD_UNKNOWN',
    ],
    nullable: true,
    description: 'Почему строка не вошла в расходы; null — вошла',
  })
  exclusion!: string | null;
  @ApiProperty({ type: CostSalaryResponse, nullable: true })
  salary!: CostSalaryResponse | null;
}
export class ProductionCostsResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() version!: string;
  @ApiProperty({
    description: 'Есть право на основания: видны роли, люди и ставки',
  })
  detailed!: boolean;
  @ApiProperty({ type: [ProductionMonthResponse] })
  byMonth!: ProductionMonthResponse[];
  @ApiProperty({ type: LateAdjustmentsResponse, nullable: true })
  lateAdjustments!: LateAdjustmentsResponse | null;
  @ApiProperty({ type: [CostRoleResponse] }) roles!: CostRoleResponse[];
  @ApiProperty({ type: [CostComponentResponse] })
  components!: CostComponentResponse[];
  @ApiProperty({
    ...NULLABLE,
    description: 'Сумма всей выборки; null — нет права на основания',
  })
  total!: string | null;
  @ApiProperty({ type: [CostLineResponse] }) items!: CostLineResponse[];
  @ApiProperty({ type: BreakdownMetaResponse }) meta!: BreakdownMetaResponse;
}
