import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsUUID, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { REPORT_STATES } from '../../application/adwave-report-meta';
import type {
  AccrualReportOrder,
  AccrualReportQuery,
} from '../../application/adwave-accrual-report';
import type {
  ProjectReportOrder,
  ProjectReportQuery,
} from '../../application/adwave-project-report';
import {
  ACCRUAL_SORTS,
  ACCRUAL_STATES,
  PROJECT_METRICS,
  PROJECT_SORTS,
  type AccrualSort,
  type AccrualState,
  type ProjectMetric,
  type ProjectSort,
} from '../../domain/adwave-report';
import {
  StatementAdjustmentResponse,
  StatementRoleResponse,
} from './adwave-statement-response.dto';

const COMPLETENESS = ['COMPLETE', 'INCOMPLETE'] as const;
const ORDERS = ['asc', 'desc'] as const;
const CARRY_STATES = [
  'CONFIRMED',
  'SOURCE_NOT_CLOSED',
  'SOURCE_MISSING',
  'AMOUNT_DIFFERS',
  'NOT_IN_MONTH',
];
const NULLABLE = { type: String, nullable: true } as const;
const flag = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class VersionQueryDto {
  @ApiProperty({
    description:
      'Версия из сводки с теми же фильтрами; другая — FINANCE_REPORT_CHANGED',
  })
  @Matches(/^[0-9a-f]{32}$/)
  version!: string;
}

export class ProjectReportQueryDto implements ProjectReportQuery {
  @ApiPropertyOptional({ description: 'Направление; по умолчанию — AdWave' })
  @Omittable()
  @IsUUID()
  directionId?: string;
  @ApiPropertyOptional({
    format: 'date',
    description: 'Начало договорного периода с даты; по умолчанию — 1-е число',
  })
  @Omittable()
  @IsBusinessDate()
  from?: string;
  @ApiPropertyOptional({
    format: 'date',
    description: 'По дату включительно; по умолчанию — конец месяца',
  })
  @Omittable()
  @IsBusinessDate()
  to?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() responsibleUserId?: string;
  @ApiPropertyOptional({ enum: COMPLETENESS })
  @Omittable()
  @IsIn(COMPLETENESS)
  completeness?: (typeof COMPLETENESS)[number];
  @ApiPropertyOptional({ description: 'Только отрицательная маржа' })
  @Omittable()
  @Transform(flag)
  @IsBoolean()
  negativeMargin?: boolean;
  @ApiPropertyOptional({ description: 'Только маржа ниже плана' })
  @Omittable()
  @Transform(flag)
  @IsBoolean()
  belowPlan?: boolean;
}
export class ProjectReportVersionQueryDto extends IntersectionType(
  ProjectReportQueryDto,
  VersionQueryDto,
) {}
export class ProjectReportExportQueryDto
  extends ProjectReportVersionQueryDto
  implements ProjectReportOrder
{
  @ApiPropertyOptional({ enum: PROJECT_SORTS, default: 'startsOn' })
  @Omittable()
  @IsIn(PROJECT_SORTS)
  sort: ProjectSort = 'startsOn';
  @ApiPropertyOptional({ enum: ORDERS, default: 'desc' })
  @Omittable()
  @IsIn(ORDERS)
  order: 'asc' | 'desc' = 'desc';
}
export class ProjectReportRowsQueryDto extends IntersectionType(
  ProjectReportExportQueryDto,
  PageQueryDto,
) {}
export class ProjectMetricParams {
  @ApiProperty({ enum: PROJECT_METRICS })
  @IsIn(PROJECT_METRICS)
  metric!: ProjectMetric;
}

export class AccrualReportQueryDto implements AccrualReportQuery {
  @ApiPropertyOptional({ description: 'Направление; по умолчанию — AdWave' })
  @Omittable()
  @IsUUID()
  directionId?: string;
  @ApiPropertyOptional({
    format: 'date',
    description: 'Любой день расчётного месяца; по умолчанию — текущий',
  })
  @Omittable()
  @IsBusinessDate()
  month?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() employeeId?: string;
  @ApiPropertyOptional({
    description: 'Только начисления проекта: общий оклад и выплата скрыты',
  })
  @Omittable()
  @IsUUID()
  projectId?: string;
  @ApiPropertyOptional({ enum: ACCRUAL_STATES })
  @Omittable()
  @IsIn(ACCRUAL_STATES)
  status?: AccrualState;
}
export class AccrualReportVersionQueryDto extends IntersectionType(
  AccrualReportQueryDto,
  VersionQueryDto,
) {}
export class AccrualReportExportQueryDto
  extends AccrualReportVersionQueryDto
  implements AccrualReportOrder
{
  @ApiPropertyOptional({ enum: ACCRUAL_SORTS, default: 'employee' })
  @Omittable()
  @IsIn(ACCRUAL_SORTS)
  sort: AccrualSort = 'employee';
  @ApiPropertyOptional({ enum: ORDERS, default: 'asc' })
  @Omittable()
  @IsIn(ORDERS)
  order: 'asc' | 'desc' = 'asc';
}
export class AccrualReportRowsQueryDto extends IntersectionType(
  AccrualReportExportQueryDto,
  PageQueryDto,
) {}

export class ReportOptionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
class ReportReasonResponse {
  @ApiProperty() code!: string;
  @ApiPropertyOptional({ format: 'date' }) month?: string;
  @ApiPropertyOptional({ description: 'Код пропуска расчёта 2.2' })
  issue?: string;
}
class PlanValuesResponse {
  @ApiProperty(NULLABLE) check!: string | null;
  @ApiProperty(NULLABLE) fot!: string | null;
  @ApiProperty(NULLABLE) tax!: string | null;
  @ApiProperty(NULLABLE) admin!: string | null;
  @ApiProperty(NULLABLE) cost!: string | null;
  @ApiProperty(NULLABLE) margin!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: 'Доля: 0,1771 — это 17,71 %; в отклонении — проц. пункты',
  })
  marginPct!: string | null;
}
class FactValuesResponse extends PlanValuesResponse {
  @ApiProperty(NULLABLE) fotConfirmed!: string | null;
  @ApiProperty(NULLABLE) fotPreliminary!: string | null;
}
export class MetricTotalResponse {
  @ApiProperty({ ...NULLABLE, description: 'null — значения нет, а не 0' })
  value!: string | null;
  @ApiProperty({ description: 'Сколько периодов вошло в сумму' })
  included!: number;
  @ApiProperty() total!: number;
}
export class MetricComparisonResponse {
  @ApiProperty(NULLABLE) plan!: string | null;
  @ApiProperty(NULLABLE) fact!: string | null;
  @ApiProperty(NULLABLE) deviation!: string | null;
  @ApiProperty({ description: 'Пар с известными планом и фактом' })
  included!: number;
}
class ProjectTotalsResponse {
  @ApiProperty() check!: MetricTotalResponse;
  @ApiProperty() fot!: MetricTotalResponse;
  @ApiProperty() fotConfirmed!: MetricTotalResponse;
  @ApiProperty() fotPreliminary!: MetricTotalResponse;
  @ApiProperty() tax!: MetricTotalResponse;
  @ApiProperty() admin!: MetricTotalResponse;
  @ApiProperty() cost!: MetricTotalResponse;
  @ApiProperty() margin!: MetricTotalResponse;
  @ApiProperty() marginPct!: MetricTotalResponse;
}
class ProjectComparisonResponse {
  @ApiProperty() check!: MetricComparisonResponse;
  @ApiProperty() fot!: MetricComparisonResponse;
  @ApiProperty() tax!: MetricComparisonResponse;
  @ApiProperty() admin!: MetricComparisonResponse;
  @ApiProperty() cost!: MetricComparisonResponse;
  @ApiProperty() margin!: MetricComparisonResponse;
  @ApiProperty() marginPct!: MetricComparisonResponse;
}
export class ReportHeadResponse {
  @ApiProperty({ description: 'Версия данных: передаётся в остальные запросы' })
  version!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty({ enum: ['KZT'] }) currency!: string;
  @ApiProperty({
    enum: REPORT_STATES,
    description:
      'UPDATING и OUTDATED — показана прежняя успешная версия, выгрузка закрыта',
  })
  state!: string;
  @ApiProperty({
    ...NULLABLE,
    format: 'date-time',
    description: 'Последний успешный расчёт',
  })
  updatedAt!: string | null;
  @ApiProperty({ description: 'Есть право на выгрузку' }) canExport!: boolean;
  @ApiProperty({ description: 'Доступно строк до фильтров' })
  available!: number;
}
export class ProjectReportSummaryResponse extends ReportHeadResponse {
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date' }) to!: string;
  @ApiProperty() periods!: number;
  @ApiProperty() incomplete!: number;
  @ApiProperty() totals!: ProjectTotalsResponse;
  @ApiProperty() comparison!: ProjectComparisonResponse;
  @ApiProperty({ type: [ReportOptionResponse] })
  projects!: ReportOptionResponse[];
  @ApiProperty({ type: [ReportOptionResponse] })
  responsibles!: ReportOptionResponse[];
}
export class ProjectReportRowResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() seqNo!: number;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
  @ApiProperty({ type: ReportOptionResponse, nullable: true })
  responsible!: ReportOptionResponse | null;
  @ApiProperty() fact!: FactValuesResponse;
  @ApiProperty({ type: PlanValuesResponse, nullable: true })
  plan!: PlanValuesResponse | null;
  @ApiProperty({ type: PlanValuesResponse, nullable: true })
  deviation!: PlanValuesResponse | null;
  @ApiProperty() complete!: boolean;
  @ApiProperty() fotKnown!: string;
  @ApiProperty({ ...NULLABLE, description: 'Возврат клиенту, отдельно от ФОТ' })
  refund!: string | null;
  @ApiProperty({ type: [ReportReasonResponse] })
  reasons!: ReportReasonResponse[];
}
class ReportRunResponse {
  @ApiProperty() runId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty() version!: number;
  @ApiProperty() state!: string;
  @ApiProperty(NULLABLE) statementId!: string | null;
  @ApiProperty(NULLABLE) statementStatus!: string | null;
}
class ReportChangeResponse {
  @ApiProperty({ description: 'Вид правки: QUALITY, TEAM, PERIOD, RATE …' })
  sourceType!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class ProjectReportPeriodResponse extends ProjectReportRowResponse {
  @ApiProperty({ type: [ReportRunResponse] }) runs!: ReportRunResponse[];
  @ApiProperty({ enum: ['CONTRACT', 'PERIOD_FACTS'], nullable: true })
  checkSource!: string | null;
  @ApiProperty({ enum: ['PLAN', 'PARAMETERS'], nullable: true })
  profileSource!: string | null;
  @ApiProperty({
    type: [ReportChangeResponse],
    description: 'Правки, после которых пересчитались месяцы периода',
  })
  changes!: ReportChangeResponse[];
}
class MetricPeriodResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
  @ApiProperty() included!: boolean;
  @ApiProperty(NULLABLE) value!: string | null;
  @ApiProperty({ type: [ReportReasonResponse] })
  reasons!: ReportReasonResponse[];
}
export class ProjectMetricResponse extends MetricTotalResponse {
  @ApiProperty({ enum: PROJECT_METRICS }) metric!: string;
  @ApiProperty({ type: [MetricPeriodResponse] }) items!: MetricPeriodResponse[];
}

class ReportStatementResponse {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() revision!: number;
}
export class AccrualReportSummaryResponse extends ReportHeadResponse {
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({
    type: ReportStatementResponse,
    nullable: true,
    description: 'null — ведомости ещё нет, итога к выплате тоже',
  })
  statement!: ReportStatementResponse | null;
  @ApiProperty({ type: Number, nullable: true }) runVersion!: number | null;
  @ApiProperty() employees!: number;
  @ApiProperty() incomplete!: number;
  @ApiProperty() confirmed!: string;
  @ApiProperty() preliminary!: string;
  @ApiProperty({ ...NULLABLE, description: 'null — отбор по проекту' })
  salary!: string | null;
  @ApiProperty({ description: 'Со знаком минус' }) penalties!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty({ ...NULLABLE, description: 'Остаток прежнего реестра' })
  openingBalance!: string | null;
  @ApiProperty({ description: 'Входит в части и остаток прежнего реестра' })
  incoming!: string;
  @ApiProperty() future!: string;
  @ApiProperty({ ...NULLABLE, description: 'К выплате по ведомости 2.3–2.4' })
  payable!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'При отборе по проекту' })
  projectAmount!: string | null;
  @ApiProperty({ type: [ReportOptionResponse] })
  employeeOptions!: ReportOptionResponse[];
  @ApiProperty({ type: [ReportOptionResponse] })
  projects!: ReportOptionResponse[];
}
export class AccrualReportRowResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ enum: ACCRUAL_STATES }) state!: string;
  @ApiProperty({ type: [ReportOptionResponse] })
  projects!: ReportOptionResponse[];
  @ApiProperty() confirmed!: string;
  @ApiProperty() preliminary!: string;
  @ApiProperty({ ...NULLABLE, description: 'null — отбор по проекту' })
  salary!: string | null;
  @ApiProperty({ description: 'Со знаком минус' }) penalties!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty() incoming!: string;
  @ApiProperty() future!: string;
  @ApiProperty(NULLABLE) payable!: string | null;
  @ApiProperty(NULLABLE) projectAmount!: string | null;
  @ApiProperty({ type: [String] }) issueCodes!: string[];
  @ApiProperty({ description: 'Переносов, не подтверждённых источником' })
  carryProblems!: number;
}
class CarryLineResponse {
  @ApiProperty() periodId!: string;
  @ApiProperty() assignmentId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty({ format: 'date' }) sourceMonth!: string;
  @ApiProperty({ format: 'date' }) targetMonth!: string;
  @ApiProperty() amount!: string;
  @ApiProperty(NULLABLE) statementId!: string | null;
  @ApiProperty({ enum: CARRY_STATES }) state!: string;
}
export class AccrualReportEmployeeResponse extends AccrualReportRowResponse {
  @ApiProperty() runId!: string;
  @ApiProperty({ ...NULLABLE, description: 'Остаток прежнего реестра' })
  openingBalance!: string | null;
  @ApiProperty({ type: [StatementRoleResponse] })
  roles!: StatementRoleResponse[];
  @ApiProperty({ type: [StatementAdjustmentResponse] })
  adjustmentRows!: StatementAdjustmentResponse[];
  @ApiProperty({ type: [CarryLineResponse] })
  incomingLines!: CarryLineResponse[];
  @ApiProperty({ type: [CarryLineResponse] }) futureLines!: CarryLineResponse[];
}
