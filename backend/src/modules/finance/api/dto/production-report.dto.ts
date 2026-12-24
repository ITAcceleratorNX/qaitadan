import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import type { ProductionReportOrder } from '../../application/production-report';
import {
  PRODUCTION_METRICS,
  PRODUCTION_SORTS,
  type ProductionMetric,
  type ProductionSort,
} from '../../domain/production-economics';
import {
  MetricComparisonResponse,
  MetricTotalResponse,
  ProjectReportQueryDto,
  ReportHeadResponse,
  ReportOptionResponse,
  VersionQueryDto,
} from './adwave-report.dto';
import {
  ProductionFactResponse,
  ProductionKnownResponse,
  ProductionPlanResponse,
  ProductionReasonResponse,
} from './production-values.dto';

const ORDERS = ['asc', 'desc'] as const;
const NULLABLE = { type: String, nullable: true } as const;

/** Отбор тот же, что у отчёта AdWave; направление по умолчанию — Production. */
export class ProductionReportQueryDto extends ProjectReportQueryDto {}
export class ProductionReportVersionQueryDto extends IntersectionType(
  ProductionReportQueryDto,
  VersionQueryDto,
) {}
export class ProductionReportExportQueryDto
  extends ProductionReportVersionQueryDto
  implements ProductionReportOrder
{
  @ApiPropertyOptional({ enum: PRODUCTION_SORTS, default: 'startsOn' })
  @Omittable()
  @IsIn(PRODUCTION_SORTS)
  sort: ProductionSort = 'startsOn';
  @ApiPropertyOptional({ enum: ORDERS, default: 'desc' })
  @Omittable()
  @IsIn(ORDERS)
  order: 'asc' | 'desc' = 'desc';
}
export class ProductionReportRowsQueryDto extends IntersectionType(
  ProductionReportExportQueryDto,
  PageQueryDto,
) {}
export class ProductionMetricParams {
  @ApiProperty({ enum: PRODUCTION_METRICS })
  @IsIn(PRODUCTION_METRICS)
  metric!: ProductionMetric;
}

class ProductionTotalsResponse {
  @ApiProperty() check!: MetricTotalResponse;
  @ApiProperty() fot!: MetricTotalResponse;
  @ApiProperty() contractors!: MetricTotalResponse;
  @ApiProperty() team!: MetricTotalResponse;
  @ApiProperty() teamConfirmed!: MetricTotalResponse;
  @ApiProperty() teamPreliminary!: MetricTotalResponse;
  @ApiProperty() tax!: MetricTotalResponse;
  @ApiProperty() admin!: MetricTotalResponse;
  @ApiProperty() cost!: MetricTotalResponse;
  @ApiProperty() margin!: MetricTotalResponse;
  @ApiProperty() marginPct!: MetricTotalResponse;
}
class ProductionComparisonResponse {
  @ApiProperty() check!: MetricComparisonResponse;
  @ApiProperty() fot!: MetricComparisonResponse;
  @ApiProperty() contractors!: MetricComparisonResponse;
  @ApiProperty() team!: MetricComparisonResponse;
  @ApiProperty() tax!: MetricComparisonResponse;
  @ApiProperty() admin!: MetricComparisonResponse;
  @ApiProperty() cost!: MetricComparisonResponse;
  @ApiProperty() margin!: MetricComparisonResponse;
  @ApiProperty() marginPct!: MetricComparisonResponse;
}
class UnlinkedResponse {
  @ApiProperty() count!: number;
  @ApiProperty() amount!: string;
}
export class ProductionReportSummaryResponse extends ReportHeadResponse {
  @ApiProperty() directionName!: string;
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date' }) to!: string;
  @ApiProperty() periods!: number;
  @ApiProperty() incomplete!: number;
  @ApiProperty() totals!: ProductionTotalsResponse;
  @ApiProperty() comparison!: ProductionComparisonResponse;
  @ApiProperty({
    type: UnlinkedResponse,
    nullable: true,
    description:
      'Начисления без проекта за месяцы отчёта; null — нет права на основания',
  })
  unlinked!: UnlinkedResponse | null;
  @ApiProperty({ type: [ReportOptionResponse] })
  projects!: ReportOptionResponse[];
  @ApiProperty({ type: [ReportOptionResponse] })
  responsibles!: ReportOptionResponse[];
}
export class ProductionReportRowResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() seqNo!: number;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
  @ApiProperty({ type: ReportOptionResponse, nullable: true })
  responsible!: ReportOptionResponse | null;
  @ApiProperty() fact!: ProductionFactResponse;
  @ApiProperty({ type: ProductionPlanResponse, nullable: true })
  plan!: ProductionPlanResponse | null;
  @ApiProperty({ type: ProductionPlanResponse, nullable: true })
  deviation!: ProductionPlanResponse | null;
  @ApiProperty() complete!: boolean;
  @ApiProperty({ description: 'Версия расчёта периода: та же, что в карточке' })
  version!: string;
  @ApiProperty() known!: ProductionKnownResponse;
  @ApiProperty({ ...NULLABLE, description: 'Премии: в расходы не входят' })
  bonuses!: string | null;
  @ApiProperty({ type: [ProductionReasonResponse] })
  reasons!: ProductionReasonResponse[];
}
class ProductionMetricPeriodResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
  @ApiProperty() included!: boolean;
  @ApiProperty(NULLABLE) value!: string | null;
  @ApiProperty({ type: [ProductionReasonResponse] })
  reasons!: ProductionReasonResponse[];
}
export class ProductionMetricResponse extends MetricTotalResponse {
  @ApiProperty({ enum: PRODUCTION_METRICS }) metric!: string;
  @ApiProperty({ type: [ProductionMetricPeriodResponse] })
  items!: ProductionMetricPeriodResponse[];
}
