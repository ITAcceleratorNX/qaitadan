import { ApiProperty } from '@nestjs/swagger';

const MONEY = { type: String, example: '1800000.00' } as const;
const NULLABLE_MONEY = { ...MONEY, nullable: true } as const;
const SCHEMES = [
  'FIXED',
  'PER_PROJECT',
  'FIXED_PLUS_PER_PROJECT',
  'PER_UNIT',
  'MANUAL',
  'COMMISSION',
] as const;

export class CalculationProblemResponse {
  @ApiProperty() code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: String, nullable: true }) projectRoleId!: string | null;
  @ApiProperty({ type: String, nullable: true }) roleName!: string | null;
}
export class CalculationTotalsResponse {
  @ApiProperty(MONEY) price!: string;
  @ApiProperty(MONEY) fotTotal!: string;
  @ApiProperty(MONEY) taxAmount!: string;
  @ApiProperty(MONEY) marginBeforeAdmin!: string;
  @ApiProperty(MONEY) adminShare!: string;
  @ApiProperty(MONEY) costTotal!: string;
  @ApiProperty(MONEY) margin!: string;
  @ApiProperty({ type: String, example: '18.04', description: 'Проценты' })
  marginPct!: string;
  @ApiProperty({
    ...NULLABLE_MONEY,
    description: 'Ориентир: цена без убытка. null — рассчитать нельзя',
  })
  breakEvenPrice!: string | null;
  @ApiProperty() formulaVersion!: string;
}
/** Ставки и оклады — только с правом на базовые ставки; иначе null. */
export class CalculationLineResponse {
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty() participates!: boolean;
  @ApiProperty(NULLABLE_MONEY) lineTotal!: string | null;
  @ApiProperty(NULLABLE_MONEY) salary!: string | null;
  @ApiProperty({ type: String, nullable: true }) plannedProjects!:
    string | null;
  @ApiProperty(NULLABLE_MONEY) ratePerProject!: string | null;
  @ApiProperty(NULLABLE_MONEY) fixedShare!: string | null;
}
/** Финансовый профиль — только с правом на финансовые параметры. */
export class CalculationProfileResponse {
  @ApiProperty({ type: String, example: '0.03' }) taxRate!: string;
  @ApiProperty() plannedProjectsCount!: number;
  @ApiProperty(MONEY) avgAgencyCheck!: string;
  @ApiProperty(MONEY) plannedRevenue!: string;
  @ApiProperty(MONEY) adminExpensesTotal!: string;
}
export class CalculationMotivationResponse {
  @ApiProperty() configured!: boolean;
  @ApiProperty() message!: string;
}
export class CalculationResultResponse {
  @ApiProperty() complete!: boolean;
  @ApiProperty({ type: [CalculationProblemResponse] })
  problems!: CalculationProblemResponse[];
  @ApiProperty() negativeMargin!: boolean;
  @ApiProperty({ type: CalculationTotalsResponse, nullable: true })
  totals!: CalculationTotalsResponse | null;
  @ApiProperty({ type: [CalculationLineResponse] })
  lines!: CalculationLineResponse[];
  @ApiProperty({ type: CalculationProfileResponse, nullable: true })
  profile!: CalculationProfileResponse | null;
  @ApiProperty({ type: Date, nullable: true }) calculatedAt!: Date | null;
  @ApiProperty({ type: CalculationMotivationResponse })
  motivation!: CalculationMotivationResponse;
}
export class CalculationServiceResponse {
  @ApiProperty() serviceId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['MONTHLY', 'ONE_TIME'] }) billingType!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) volume!: string | null;
}
export class CalculationResourceResponse {
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() participates!: boolean;
  @ApiProperty({ type: String, nullable: true }) units!: string | null;
  @ApiProperty(NULLABLE_MONEY) manualAmount!: string | null;
}
export class CalculationResponse {
  @ApiProperty() id!: string;
  @ApiProperty() dealId!: string;
  @ApiProperty({ description: 'Номер версии расчёта по сделке' })
  number!: number;
  @ApiProperty({
    enum: ['DRAFT', 'FIXED', 'SUPERSEDED'],
    description: 'FIXED — выбранная зафиксированная версия',
  })
  status!: 'DRAFT' | 'FIXED' | 'SUPERSEDED';
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: Date, nullable: true }) fixedAt!: Date | null;
  @ApiProperty(NULLABLE_MONEY) price!: string | null;
  @ApiProperty({ type: [CalculationServiceResponse] })
  services!: CalculationServiceResponse[];
  @ApiProperty({ type: [CalculationResourceResponse] })
  resources!: CalculationResourceResponse[];
  @ApiProperty({ type: CalculationResultResponse })
  result!: CalculationResultResponse;
}
export class CalculationRoleResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SCHEMES, nullable: true }) scheme!: string | null;
  @ApiProperty({ enum: ['OK', 'MISSING', 'AMBIGUOUS'] }) rateStatus!: string;
}
export class CalculationContextResponse {
  @ApiProperty({ description: 'Можно ли текущему пользователю менять расчёт' })
  editable!: boolean;
  @ApiProperty() profileAvailable!: boolean;
  @ApiProperty({ type: [CalculationRoleResponse] })
  roles!: CalculationRoleResponse[];
  @ApiProperty({ type: CalculationMotivationResponse })
  motivation!: CalculationMotivationResponse;
}
