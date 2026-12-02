import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';
export class ScopeItemResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: enumCodes('serviceType') }) billingType!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) plannedVolume!: string | null;
  @ApiPropertyOptional() completedVolume?: string;
  @ApiProperty() quantity!: string;
  @ApiPropertyOptional() unitPrice?: string;
  @ApiPropertyOptional() totalPrice?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) serviceId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) packageId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) contractItemId?:
    string | null;
}
export class ProjectPeriodResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() seqNo!: number;
  @ApiProperty() startsOn!: string;
  @ApiProperty() endsOn!: string;
  @ApiProperty({ enum: enumCodes('projectPeriodStatus') }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [ScopeItemResponse] }) items!: ScopeItemResponse[];
  @ApiPropertyOptional() prolongationDueOn?: string;
  @ApiPropertyOptional({ enum: enumCodes('prolongationResult') })
  prolongationResult?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) refusalReasonId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) refusalComment?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) decidedById?:
    string | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) decidedAt?: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true }) previousPeriodId?:
    string | null;
  @ApiPropertyOptional() currency?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) fxRate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) fxRateDate?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) contractVersionId?:
    string | null;
}
export class ProjectClientResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
export class ProjectResponse {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() name?: string;
  @ApiPropertyOptional({ type: ProjectClientResponse })
  client?: ProjectClientResponse;
  @ApiPropertyOptional() directionId?: string;
  @ApiPropertyOptional({ enum: enumCodes('projectStatus') }) status?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) startDate?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) endDate?:
    string | null;
  @ApiPropertyOptional() version?: number;
  @ApiPropertyOptional({ type: ProjectPeriodResponse, nullable: true })
  latestPeriod?: ProjectPeriodResponse | null;
  @ApiPropertyOptional() dealId?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) contractId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) description?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) code?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) responsibleUserId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) complexityLevelId?:
    string | null;
  @ApiPropertyOptional({ type: Date, nullable: true })
  handedOverAt?: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) launchedAt?: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) closedAt?: Date | null;
  @ApiPropertyOptional() createdAt?: Date;
  @ApiPropertyOptional() updatedAt?: Date;
}
export class ProlongationResponse {
  @ApiProperty({ type: ProjectPeriodResponse }) period!: ProjectPeriodResponse;
  @ApiProperty({ type: ProjectPeriodResponse, nullable: true })
  nextPeriod!: ProjectPeriodResponse | null;
}
