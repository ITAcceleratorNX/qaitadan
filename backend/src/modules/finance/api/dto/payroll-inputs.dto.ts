import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
} from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes, PayRulesResponse } from '../../../directory';
import type { PayrollInputsFilter } from '../../application/payroll-inputs-query';

const NULLABLE = { type: String, nullable: true } as const;
const POINTS = 'В процентных пунктах: «60» — это 60 %';

export class PayrollInputsQueryDto
  extends PageQueryDto
  implements PayrollInputsFilter
{
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional({
    description: 'Договорный период; без него — периоды, в которые входит дата',
  })
  @Omittable()
  @IsUUID()
  periodId?: string;
  @ApiPropertyOptional({
    description: 'Дата среза YYYY-MM-DD; по умолчанию сегодня',
  })
  @Omittable()
  @IsBusinessDate()
  date?: string;
  @ApiPropertyOptional({ enum: enumCodes('payrollReadiness') })
  @Omittable()
  @IsIn(enumCodes('payrollReadiness'))
  readiness?: EnumCode<'payrollReadiness'>;
}
export class EmployeePayrollInputsQueryDto extends OmitType(
  PayrollInputsQueryDto,
  ['projectId', 'periodId'],
) {}

export class CalculatedPercentResponse {
  @ApiProperty({ enum: enumCodes('payrollReadiness') }) readiness!: string;
  @ApiPropertyOptional({ enum: enumCodes('payPercentSource'), nullable: true })
  source?: string | null;
  @ApiPropertyOptional({
    ...NULLABLE,
    description: `Измеренное значение без обрезки. ${POINTS}`,
  })
  measured?: string | null;
  @ApiPropertyOptional({
    description: `Процент, на который умножается ставка. ${POINTS}`,
  })
  payable?: string;
  @ApiPropertyOptional({ enum: enumCodes('accrualBlocker') }) reason?: string;
}
export class PayrollInputComponentResponse {
  @ApiProperty({ enum: enumCodes('payrollComponent') }) component!: string;
  @ApiProperty({ enum: enumCodes('payrollReadiness') }) readiness!: string;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), isArray: true })
  gaps!: string[];
  @ApiProperty({ ...NULLABLE, description: 'ID версии условий оплаты' })
  sourceId!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description:
      'Согласованный ноль — «0.00», нет суммы — null. Сумму оклада отдаёт /finance/payroll-inputs/employees',
  })
  amount!: string | null;
  @ApiProperty({ type: CalculatedPercentResponse, nullable: true })
  payPercent!: CalculatedPercentResponse | null;
}
export class PayrollInputTierResponse {
  @ApiProperty() fromVolume!: string;
  @ApiProperty(NULLABLE) toVolume!: string | null;
  @ApiProperty() fromInclusive!: boolean;
  @ApiProperty() toInclusive!: boolean;
  @ApiProperty() rate!: string;
}
export class PayrollInputTermResponse extends PayRulesResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: enumCodes('paymentScheme') }) scheme!: string;
  @ApiProperty() currency!: string;
  @ApiProperty(NULLABLE) unitRate!: string | null;
  @ApiProperty(NULLABLE) workUnitId!: string | null;
  @ApiProperty({ enum: ['VOLUME', 'ITEM_DURATION'] }) tierBasis!: string;
  @ApiProperty({ type: [PayrollInputTierResponse] })
  tiers!: PayrollInputTierResponse[];
}
export class PayrollInputResultItemResponse {
  @ApiProperty() position!: number;
  @ApiProperty({ type: Number, nullable: true })
  durationSeconds!: number | null;
}
export class PayrollInputResultResponse {
  @ApiProperty({ description: 'ID приёмки' }) id!: string;
  @ApiProperty(NULLABLE) scopeItemId!: string | null;
  @ApiProperty({ format: 'date' }) acceptedOn!: string;
  @ApiProperty(NULLABLE) workUnitId!: string | null;
  @ApiProperty() volume!: string;
  @ApiProperty({
    ...NULLABLE,
    description: 'Условия, закреплённые при приёмке; null — ставки не было',
  })
  paymentTermId!: string | null;
  @ApiProperty({ type: [PayrollInputResultItemResponse] })
  items!: PayrollInputResultItemResponse[];
}
export class PayrollInputSegmentResponse {
  @ApiProperty({ ...NULLABLE, description: 'ID отрезка условий назначения' })
  id!: string | null;
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date', description: 'Последний день включительно' })
  to!: string;
  @ApiProperty({ type: PayrollInputTermResponse, nullable: true })
  term!: PayrollInputTermResponse | null;
  @ApiProperty({ type: [PayrollInputComponentResponse] })
  components!: PayrollInputComponentResponse[];
  @ApiProperty({
    type: [PayrollInputResultResponse],
    description: 'Принятые работы; только у сдельных условий',
  })
  results!: PayrollInputResultResponse[];
}
export class PayrollInputScopeResponse {
  @ApiProperty() scopeItemId!: string;
  @ApiProperty() itemName!: string;
  @ApiProperty(NULLABLE) workUnitId!: string | null;
  @ApiProperty(NULLABLE) contractPlan!: string | null;
  @ApiProperty(NULLABLE) personalPlan!: string | null;
  @ApiProperty() accepted!: string;
  @ApiProperty({ description: 'Объём незакрытых задач' }) reserved!: string;
  @ApiProperty({
    ...NULLABLE,
    description: `Личный план от договорного; null — нет плана. ${POINTS}`,
  })
  sharePercent!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: `Принято от личного плана, без обрезки. ${POINTS}`,
  })
  completionPercent!: string | null;
}
export class PayrollInputRecipientResponse {
  @ApiProperty({ description: 'ID в реестре сотрудников и партнёров' })
  employeeId!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ enum: enumCodes('employeeCategory') }) category!: string;
  @ApiProperty() isOrganization!: boolean;
}
export class PayrollInputAssignmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: 'date' }) validFrom!: string;
  @ApiProperty({
    ...NULLABLE,
    format: 'date',
    description: 'Первый день без участника; null — бессрочно',
  })
  validTo!: string | null;
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleCode!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty(NULLABLE) specializationId!: string | null;
}
export class PayrollInputProjectResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() directionId!: string;
}
export class PayrollInputPeriodResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
}
export class PayrollInputPercentChoiceResponse {
  @ApiProperty() id!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty({ enum: enumCodes('payPercentSource'), nullable: true })
  source!: string | null;
  @ApiProperty({ ...NULLABLE, description: POINTS }) percent!: string | null;
  @ApiProperty() reason!: string;
}
@ApiExtraModels(CalculatedPercentResponse)
export class PayrollInputResponse {
  @ApiProperty({ format: 'date', description: 'Дата среза' }) asOf!: string;
  @ApiProperty({
    ...NULLABLE,
    description: 'Версия правил зарплаты; null — действуют начальные',
  })
  rulesVersionId!: string | null;
  @ApiProperty() project!: PayrollInputProjectResponse;
  @ApiProperty() period!: PayrollInputPeriodResponse;
  @ApiProperty() assignment!: PayrollInputAssignmentResponse;
  @ApiProperty() recipient!: PayrollInputRecipientResponse;
  @ApiProperty({ type: [PayrollInputScopeResponse] })
  scope!: PayrollInputScopeResponse[];
  @ApiProperty({
    type: PayrollInputPercentChoiceResponse,
    nullable: true,
    description: 'Решение по проценту в этом назначении; важнее условий',
  })
  percentChoice!: PayrollInputPercentChoiceResponse | null;
  @ApiProperty({ type: [PayrollInputSegmentResponse] })
  segments!: PayrollInputSegmentResponse[];
  @ApiProperty({
    enum: enumCodes('payrollReadiness'),
    description: 'Готовность данных. Начисление она не подтверждает',
  })
  readiness!: string;
}
export class EmployeePayrollInputResponse {
  @ApiProperty({ format: 'date', description: 'Дата среза' }) asOf!: string;
  @ApiProperty() recipient!: PayrollInputRecipientResponse;
  @ApiProperty({ type: [PayrollInputComponentResponse] })
  components!: PayrollInputComponentResponse[];
  @ApiProperty({
    type: PayrollInputTermResponse,
    nullable: true,
    description: 'Условия комиссии: процент, база, событие',
  })
  commission!: PayrollInputTermResponse | null;
  @ApiProperty({ enum: enumCodes('payrollReadiness') }) readiness!: string;
}
