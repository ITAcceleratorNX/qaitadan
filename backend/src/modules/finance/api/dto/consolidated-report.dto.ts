import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
} from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { REPORT_STATES } from '../../application/adwave-report-meta';
import type { ConsolidatedAccrualsOrder } from '../../application/consolidated/consolidated-accruals';
import type { ConsolidatedProjectsOrder } from '../../application/consolidated/consolidated-projects';
import { ACCRUAL_STATES } from '../../domain/adwave-report';
import {
  CONSOLIDATED_METRICS,
  CONSOLIDATED_SORTS,
  DIRECTION_KINDS,
  PAY_SORTS,
  RECIPIENT_KINDS,
  type ConsolidatedMetric,
  type ConsolidatedSort,
  type PaySort,
  type RecipientKind,
} from '../../domain/consolidated-report';
import {
  AccrualReportQueryDto,
  MetricComparisonResponse,
  MetricTotalResponse,
  ProjectReportQueryDto,
  ReportOptionResponse,
  VersionQueryDto,
} from './adwave-report.dto';
import { ProductionReasonResponse } from './production-values.dto';

const ORDERS = ['asc', 'desc'] as const;
const NULLABLE = { type: String, nullable: true } as const;
const NUMBER = { type: Number, nullable: true } as const;
const ONE_DIRECTION = 'Одно направление; по умолчанию — все доступные';

export class ConsolidatedProjectsQueryDto extends OmitType(
  ProjectReportQueryDto,
  ['directionId'] as const,
) {
  @ApiPropertyOptional({ description: ONE_DIRECTION })
  @Omittable()
  @IsUUID()
  directionId?: string;
}
export class ConsolidatedProjectsVersionQueryDto extends IntersectionType(
  ConsolidatedProjectsQueryDto,
  VersionQueryDto,
) {}
export class ConsolidatedProjectsExportQueryDto
  extends ConsolidatedProjectsVersionQueryDto
  implements ConsolidatedProjectsOrder
{
  @ApiPropertyOptional({ enum: CONSOLIDATED_SORTS, default: 'startsOn' })
  @Omittable()
  @IsIn(CONSOLIDATED_SORTS)
  sort: ConsolidatedSort = 'startsOn';
  @ApiPropertyOptional({ enum: ORDERS, default: 'desc' })
  @Omittable()
  @IsIn(ORDERS)
  order: 'asc' | 'desc' = 'desc';
}
export class ConsolidatedProjectsRowsQueryDto extends IntersectionType(
  ConsolidatedProjectsExportQueryDto,
  PageQueryDto,
) {}
export class ConsolidatedMetricParams {
  @ApiProperty({ enum: CONSOLIDATED_METRICS })
  @IsIn(CONSOLIDATED_METRICS)
  metric!: ConsolidatedMetric;
}
export class ConsolidatedBasisParams extends ConsolidatedMetricParams {
  @ApiProperty() @IsUUID() periodId!: string;
}

export class ConsolidatedAccrualsQueryDto extends OmitType(
  AccrualReportQueryDto,
  ['directionId'] as const,
) {
  @ApiPropertyOptional({ description: ONE_DIRECTION })
  @Omittable()
  @IsUUID()
  directionId?: string;
  @ApiPropertyOptional({ enum: RECIPIENT_KINDS })
  @Omittable()
  @IsIn(RECIPIENT_KINDS)
  recipientType?: RecipientKind;
}
export class ConsolidatedAccrualsVersionQueryDto extends IntersectionType(
  ConsolidatedAccrualsQueryDto,
  VersionQueryDto,
) {}
export class ConsolidatedAccrualsExportQueryDto
  extends ConsolidatedAccrualsVersionQueryDto
  implements ConsolidatedAccrualsOrder
{
  @ApiPropertyOptional({ enum: PAY_SORTS, default: 'employee' })
  @Omittable()
  @IsIn(PAY_SORTS)
  sort: PaySort = 'employee';
  @ApiPropertyOptional({ enum: ORDERS, default: 'asc' })
  @Omittable()
  @IsIn(ORDERS)
  order: 'asc' | 'desc' = 'asc';
}
class RecipientGroupDto {
  @ApiPropertyOptional({
    enum: RECIPIENT_KINDS,
    default: 'EMPLOYEE',
    description: 'Список: сотрудники или партнёры. На версию не влияет',
  })
  @Omittable()
  @IsIn(RECIPIENT_KINDS)
  group: RecipientKind = 'EMPLOYEE';
}
export class ConsolidatedAccrualsRowsQueryDto extends IntersectionType(
  ConsolidatedAccrualsExportQueryDto,
  IntersectionType(RecipientGroupDto, PageQueryDto),
) {}
export class ConsolidatedRecipientQueryDto extends IntersectionType(
  ConsolidatedAccrualsVersionQueryDto,
  RecipientGroupDto,
) {}

class ReportDirectionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: DIRECTION_KINDS }) kind!: string;
}
class ReportSourceResponse extends ReportDirectionResponse {
  @ApiProperty({
    enum: ['OK', 'UNAVAILABLE'],
    description:
      'UNAVAILABLE — источник не ответил: его сумм и общего итога нет',
  })
  status!: string;
  @ApiProperty({ enum: REPORT_STATES, nullable: true }) state!: string | null;
  @ApiProperty({ ...NULLABLE, format: 'date-time' }) updatedAt!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Версия данных направления' })
  version!: string | null;
}
class ConsolidatedHeadResponse {
  @ApiProperty({
    description:
      'Единая версия по фильтрам, правам и версиям источников: передаётся в остальные запросы',
  })
  version!: string;
  @ApiProperty({ enum: ['KZT'] }) currency!: string;
  @ApiProperty({ enum: REPORT_STATES, description: 'Худшее из направлений' })
  state!: string;
  @ApiProperty({
    ...NULLABLE,
    format: 'date-time',
    description: 'Самый давний из успешных расчётов направлений',
  })
  updatedAt!: string | null;
  @ApiProperty({
    description: 'Не все направления ответили: общего итога и выгрузки нет',
  })
  unavailable!: boolean;
  @ApiProperty() canExport!: boolean;
  @ApiProperty({ description: 'Доступно строк до фильтров' })
  available!: number;
}

class ConsolidatedMetricTotals {
  @ApiProperty() check!: MetricTotalResponse;
  @ApiProperty() fot!: MetricTotalResponse;
  @ApiProperty({
    description: 'Охват — по Production: у AdWave такой статьи нет',
  })
  contractors!: MetricTotalResponse;
  @ApiProperty() tax!: MetricTotalResponse;
  @ApiProperty() admin!: MetricTotalResponse;
  @ApiProperty() cost!: MetricTotalResponse;
  @ApiProperty() margin!: MetricTotalResponse;
  @ApiProperty() marginPct!: MetricTotalResponse;
}
class ConsolidatedMetricComparison {
  @ApiProperty() check!: MetricComparisonResponse;
  @ApiProperty() fot!: MetricComparisonResponse;
  @ApiProperty() contractors!: MetricComparisonResponse;
  @ApiProperty() tax!: MetricComparisonResponse;
  @ApiProperty() admin!: MetricComparisonResponse;
  @ApiProperty() cost!: MetricComparisonResponse;
  @ApiProperty() margin!: MetricComparisonResponse;
  @ApiProperty() marginPct!: MetricComparisonResponse;
}
class ConsolidatedTotalResponse {
  @ApiProperty() periods!: number;
  @ApiProperty() incomplete!: number;
  @ApiProperty() totals!: ConsolidatedMetricTotals;
  @ApiProperty() comparison!: ConsolidatedMetricComparison;
  @ApiProperty({
    ...NULLABLE,
    description: 'Чеки периодов, вошедших в маржу: база маржинальности',
  })
  marginCheck!: string | null;
}
class UnlinkedAccrualsResponse {
  @ApiProperty() count!: number;
  @ApiProperty() amount!: string;
}
class ConsolidatedDirectionResponse extends ReportSourceResponse {
  @ApiProperty(NUMBER) periods!: number | null;
  @ApiProperty(NUMBER) incomplete!: number | null;
  @ApiProperty({ type: ConsolidatedMetricTotals, nullable: true })
  totals!: ConsolidatedMetricTotals | null;
  @ApiProperty({ type: ConsolidatedMetricComparison, nullable: true })
  comparison!: ConsolidatedMetricComparison | null;
  @ApiProperty(NULLABLE) marginCheck!: string | null;
  @ApiProperty({
    type: UnlinkedAccrualsResponse,
    nullable: true,
    description:
      'Начисления Production без проекта: в экономику не входят; null — нет права или таких данных',
  })
  unlinked!: UnlinkedAccrualsResponse | null;
}
export class ConsolidatedProjectsSummaryResponse extends ConsolidatedHeadResponse {
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date' }) to!: string;
  @ApiProperty({ type: [ConsolidatedDirectionResponse] })
  directions!: ConsolidatedDirectionResponse[];
  @ApiProperty({
    type: ConsolidatedTotalResponse,
    nullable: true,
    description:
      'Вместе; null — доступно одно направление или источник не ответил',
  })
  total!: ConsolidatedTotalResponse | null;
  @ApiProperty({ type: [ReportOptionResponse] })
  projects!: ReportOptionResponse[];
  @ApiProperty({ type: [ReportOptionResponse] })
  responsibles!: ReportOptionResponse[];
}

class ConsolidatedValuesResponse {
  @ApiProperty(NULLABLE) check!: string | null;
  @ApiProperty(NULLABLE) fot!: string | null;
  @ApiProperty(NULLABLE) contractors!: string | null;
  @ApiProperty(NULLABLE) tax!: string | null;
  @ApiProperty(NULLABLE) admin!: string | null;
  @ApiProperty(NULLABLE) cost!: string | null;
  @ApiProperty(NULLABLE) margin!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: 'Доля: 0,1751 — это 17,51 %; в отклонении — проц. пункты',
  })
  marginPct!: string | null;
}
class ConsolidatedPeriodResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() direction!: ReportDirectionResponse;
}
export class ConsolidatedProjectRowResponse extends ConsolidatedPeriodResponse {
  @ApiProperty() seqNo!: number;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
  @ApiProperty({ type: ReportOptionResponse, nullable: true })
  responsible!: ReportOptionResponse | null;
  @ApiProperty() fact!: ConsolidatedValuesResponse;
  @ApiProperty({ type: ConsolidatedValuesResponse, nullable: true })
  plan!: ConsolidatedValuesResponse | null;
  @ApiProperty({ type: ConsolidatedValuesResponse, nullable: true })
  deviation!: ConsolidatedValuesResponse | null;
  @ApiProperty() complete!: boolean;
  @ApiProperty({
    ...NULLABLE,
    description: 'Возврат клиенту AdWave: отдельно, из чека не вычитается',
  })
  refund!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: 'Премии и комиссии Production: в расходы не входят',
  })
  bonuses!: string | null;
  @ApiProperty({ type: [ProductionReasonResponse] })
  reasons!: ProductionReasonResponse[];
}
class ConsolidatedMetricPeriod extends ConsolidatedPeriodResponse {
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
  @ApiProperty() included!: boolean;
  @ApiProperty(NULLABLE) value!: string | null;
  @ApiProperty({ type: [ProductionReasonResponse] })
  reasons!: ProductionReasonResponse[];
}
export class ConsolidatedMetricResponse extends MetricTotalResponse {
  @ApiProperty({ enum: CONSOLIDATED_METRICS }) metric!: string;
  @ApiProperty({ type: [ConsolidatedMetricPeriod] })
  items!: ConsolidatedMetricPeriod[];
}
class ConsolidatedPartResponse {
  @ApiProperty({ enum: CONSOLIDATED_METRICS }) metric!: string;
  @ApiProperty(NULLABLE) value!: string | null;
  @ApiProperty(NULLABLE) plan!: string | null;
  @ApiProperty(NULLABLE) deviation!: string | null;
}
class ConsolidatedCostResponse {
  @ApiProperty({ description: 'Ключ основания в источнике' }) key!: string;
  @ApiProperty({ enum: ['FOT', 'CONTRACTORS'] }) article!: string;
  @ApiProperty() component!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty(NULLABLE) employeeName!: string | null;
  @ApiProperty({ format: 'date', description: 'Месяц работы' }) month!: string;
  @ApiProperty({ description: 'Точная сумма до округления' }) amount!: string;
  @ApiProperty() confirmed!: boolean;
  @ApiProperty({ ...NULLABLE, description: 'Почему не вошла в расходы' })
  exclusion!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Начисление реестра (Production)' })
  accrualId!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Расчёт зарплаты AdWave' })
  runId!: string | null;
}
export class ConsolidatedBasisResponse extends ConsolidatedPeriodResponse {
  @ApiProperty({ enum: CONSOLIDATED_METRICS }) metric!: string;
  @ApiProperty(NULLABLE) value!: string | null;
  @ApiProperty(NULLABLE) plan!: string | null;
  @ApiProperty(NULLABLE) deviation!: string | null;
  @ApiProperty({ type: [ProductionReasonResponse] })
  reasons!: ProductionReasonResponse[];
  @ApiProperty({ type: [ConsolidatedPartResponse] })
  parts!: ConsolidatedPartResponse[];
  @ApiProperty({ description: 'Есть право на основания начислений' })
  detailed!: boolean;
  @ApiProperty({ type: [ConsolidatedCostResponse] })
  lines!: ConsolidatedCostResponse[];
}

class PayValuesResponse {
  @ApiProperty({
    ...NULLABLE,
    description: 'null — отбор по проекту или конфликт оклада, а не ноль',
  })
  salary!: string | null;
  @ApiProperty(NULLABLE) variable!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Поправки и штрафы со знаком' })
  adjustments!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Входящий остаток: уже в выплате' })
  incoming!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'Будущий остаток: не в выплате' })
  future!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: 'null — нет ведомости, конфликт оклада или отбор по проекту',
  })
  payable!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: '«Начисления по проекту»; null — проект не выбран',
  })
  projectAmount!: string | null;
}
class DirectionPayResponse extends PayValuesResponse {
  @ApiProperty() directionId!: string;
  @ApiProperty({ enum: ACCRUAL_STATES }) state!: string;
  @ApiProperty({ enum: ['HERE', 'ELSEWHERE', 'UNDECIDED', 'NONE'] })
  salaryPlace!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Начислено за месяц без остатков: оклад, переменная часть и поправки. Есть и до ведомости; null — при отборе по проекту или если рассчитать нельзя',
  })
  accrued!: string | null;
}
class PayIssueResponse {
  @ApiProperty() directionId!: string;
  @ApiProperty() code!: string;
}
const PAY_CONFLICTS = [
  'SALARY_TWICE',
  'SALARY_UNDECIDED',
  'SALARY_NOT_IN_HOME',
  'STATEMENT_MISSING',
];
export class ConsolidatedAccrualRowResponse extends PayValuesResponse {
  @ApiProperty({ description: 'Тип получателя и его ID' }) key!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ enum: RECIPIENT_KINDS }) recipientType!: string;
  @ApiProperty({ enum: ACCRUAL_STATES }) state!: string;
  @ApiProperty({ type: [DirectionPayResponse] })
  directions!: DirectionPayResponse[];
  @ApiProperty({ type: [ReportOptionResponse] })
  projects!: ReportOptionResponse[];
  @ApiProperty({ enum: PAY_CONFLICTS, isArray: true }) conflicts!: string[];
  @ApiProperty({ type: [PayIssueResponse] }) issues!: PayIssueResponse[];
}
class PayCarryResponse {
  @ApiProperty({ format: 'date' }) sourceMonth!: string;
  @ApiProperty({ format: 'date' }) targetMonth!: string;
  @ApiProperty(NULLABLE) statementId!: string | null;
  @ApiProperty({
    enum: [
      'CONFIRMED',
      'SOURCE_NOT_CLOSED',
      'SOURCE_MISSING',
      'AMOUNT_DIFFERS',
      'NOT_IN_MONTH',
    ],
  })
  state!: string;
}
class PayLineResponse {
  @ApiProperty({ description: 'Ключ части в источнике' }) key!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty({ enum: RECIPIENT_KINDS }) recipientType!: string;
  @ApiProperty({
    enum: ['CURRENT', 'INCOMING', 'FUTURE', 'SEPARATE', 'UNDECIDED'],
    description: 'В выплату входят CURRENT и INCOMING',
  })
  section!: string;
  @ApiProperty({ enum: ['SALARY', 'VARIABLE', 'ADJUSTMENT'] })
  component!: string;
  @ApiProperty({ description: 'Вид начисления в источнике' }) kind!: string;
  @ApiProperty(NULLABLE) projectId!: string | null;
  @ApiProperty(NULLABLE) projectName!: string | null;
  @ApiProperty(NULLABLE) projectPeriodId!: string | null;
  @ApiProperty(NULLABLE) assignmentId!: string | null;
  @ApiProperty(NULLABLE) roleName!: string | null;
  @ApiProperty({ format: 'date' }) workMonth!: string;
  @ApiProperty({
    ...NULLABLE,
    description: 'Точная сумма до округления; null — не рассчитано',
  })
  amount!: string | null;
  @ApiProperty({ type: [String] }) issues!: string[];
  @ApiProperty({
    ...NULLABLE,
    description: 'Направление, которое учитывает оклад, — у SEPARATE',
  })
  salaryDirectionId!: string | null;
  @ApiProperty(NULLABLE) paymentTermId!: string | null;
  @ApiProperty(NULLABLE) accrualId!: string | null;
  @ApiProperty({ type: PayCarryResponse, nullable: true })
  carry!: PayCarryResponse | null;
}
export class ConsolidatedRecipientResponse extends ConsolidatedAccrualRowResponse {
  @ApiProperty({ description: 'false — основания закрыты для читателя' })
  detailed!: boolean;
  @ApiProperty({ type: [PayLineResponse] }) lines!: PayLineResponse[];
}
class PayTotalsResponse {
  @ApiProperty() recipients!: number;
  @ApiProperty({ description: 'Требуют уточнения' }) incomplete!: number;
  @ApiProperty() salary!: MetricTotalResponse;
  @ApiProperty() variable!: MetricTotalResponse;
  @ApiProperty() adjustments!: MetricTotalResponse;
  @ApiProperty() incoming!: MetricTotalResponse;
  @ApiProperty() future!: MetricTotalResponse;
  @ApiProperty({ description: 'included меньше total — итог неполный' })
  payable!: MetricTotalResponse;
  @ApiProperty() projectAmount!: MetricTotalResponse;
}
class DirectionPayTotalsResponse extends PayTotalsResponse {
  @ApiProperty() directionId!: string;
}
class PayGroupResponse {
  @ApiProperty({
    type: PayTotalsResponse,
    nullable: true,
    description:
      'Вместе; null — доступно одно направление или источник не ответил',
  })
  total!: PayTotalsResponse | null;
  @ApiProperty({ type: [DirectionPayTotalsResponse] })
  directions!: DirectionPayTotalsResponse[];
}
class PayStatementResponse {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() revision!: number;
}
class PaySourceResponse extends ReportSourceResponse {
  @ApiProperty({ type: PayStatementResponse, nullable: true })
  statement!: PayStatementResponse | null;
  @ApiProperty(NUMBER) runVersion!: number | null;
}
export class ConsolidatedAccrualsSummaryResponse extends ConsolidatedHeadResponse {
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({
    description: 'Выбран проект: общий оклад и выплата сотрудника скрыты',
  })
  byProject!: boolean;
  @ApiProperty({ type: [PaySourceResponse] }) directions!: PaySourceResponse[];
  @ApiProperty({ description: 'Нет обязательной ведомости: общей выплаты нет' })
  statementMissing!: boolean;
  @ApiProperty({ description: 'Не все ведомости утверждены' })
  preliminary!: boolean;
  @ApiProperty({ description: 'Строк с конфликтом оклада' })
  conflicts!: number;
  @ApiProperty() employees!: PayGroupResponse;
  @ApiProperty({
    description: 'Внешние исполнители: в итог сотрудников не входят',
  })
  partners!: PayGroupResponse;
  @ApiProperty({ type: [ReportOptionResponse] })
  recipients!: ReportOptionResponse[];
  @ApiProperty({ type: [ReportOptionResponse] })
  projects!: ReportOptionResponse[];
}
