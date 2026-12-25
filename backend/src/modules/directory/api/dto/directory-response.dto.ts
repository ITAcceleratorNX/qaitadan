import { PayRulesResponse } from './pay-rules.dto';
import { ApiProperty } from '@nestjs/swagger';
import { ReferenceRefResponse } from '../../../../platform/reference-data';
import { ENUM_LABELS, enumCodes } from '../../domain/enum-labels';

const DATE = { type: String, format: 'date', example: '2026-12-01' } as const;
const NULLABLE_DATE = { ...DATE, nullable: true } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const NULLABLE_REF = { type: ReferenceRefResponse, nullable: true } as const;

export class DirectionResponse extends ReferenceRefResponse {
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: 'integer' }) sortOrder!: number;
  @ApiProperty({ example: '#2563EB' }) color!: string;
  @ApiProperty() contractNumberPrefix!: string;
  @ApiProperty() requiresStrategySession!: boolean;
  @ApiProperty({
    description: 'Оплата по схемам AdWave; задаётся миграцией, не формой',
  })
  adwavePay!: boolean;
  @ApiProperty({ enum: enumCodes('teamAssignmentMode') })
  teamAssignmentMode!: string;
  @ApiProperty({ type: 'integer' }) prolongationLeadDays!: number;
  @ApiProperty({ type: ReferenceRefResponse })
  prolongationOwnerRole!: ReferenceRefResponse;
}

export class ComplexityLevelResponse {
  @ApiProperty() id!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 }) level!: number;
  @ApiProperty() name!: string;
  @ApiProperty(NULLABLE_TEXT) criteria!: string | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: '1.25' })
  coefficient!: string | null;
}

export class ComplexityLevelListResponse {
  @ApiProperty({ type: [ComplexityLevelResponse] })
  items!: ComplexityLevelResponse[];
}

export class ExchangeRateResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'USD' }) currency!: string;
  @ApiProperty(DATE) rateDate!: string;
  @ApiProperty({ example: '512.34' }) rateToKzt!: string;
  @ApiProperty({ enum: enumCodes('exchangeRateSource') }) source!: string;
}

/** Подписи фиксированных значений: { группа: [{ code, labelRu }] }. */
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- свойства по группам ENUM_LABELS добавляет цикл ниже
export class EnumLabelsResponse {}
for (const [name, labels] of Object.entries(ENUM_LABELS)) {
  ApiProperty({
    type: 'array',
    items: {
      type: 'object',
      required: ['code', 'labelRu'],
      properties: {
        code: { type: 'string', enum: Object.keys(labels) },
        labelRu: { type: 'string' },
      },
    },
  })(EnumLabelsResponse.prototype, name);
}

export class EmployeeRefResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
}

export class ResponsibleEmployeeResponse extends EmployeeRefResponse {
  @ApiProperty({ enum: enumCodes('employeeCategory') }) category!: string;
  @ApiProperty(NULLABLE_TEXT) position!: string | null;
}

/** Общее у услуг и пакетов. */
class CatalogItemResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty(NULLABLE_TEXT) code!: string | null;
  @ApiProperty(NULLABLE_TEXT) description!: string | null;
  @ApiProperty({
    ...NULLABLE_REF,
    description: 'null — подходит всем направлениям',
  })
  direction!: ReferenceRefResponse | null;
  @ApiProperty(NULLABLE_DATE) validFrom!: string | null;
  @ApiProperty(NULLABLE_DATE) validTo!: string | null;
  @ApiProperty({ type: ResponsibleEmployeeResponse, nullable: true })
  responsibleEmployee!: ResponsibleEmployeeResponse | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class ServiceResponse extends CatalogItemResponse {
  @ApiProperty({ type: [String] }) specializationIds!: string[];
  @ApiProperty({ enum: enumCodes('serviceType') }) type!: string;
  @ApiProperty() billingUnit!: string;
  @ApiProperty(NULLABLE_TEXT) workScope!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '150000.00' })
  unitPrice!: string | null;
  @ApiProperty(NULLABLE_REF) workUnit!: ReferenceRefResponse | null;
  @ApiProperty({ ...NULLABLE_TEXT, description: 'В единицах workUnit' })
  baseVolume!: string | null;
}

/** Пакет в списке: без позиций, только их число и сумма. */
export class PackageSummaryResponse extends CatalogItemResponse {
  @ApiProperty({ type: String, nullable: true, example: '450000.00' }) price!:
    string | null;
  @ApiProperty() isSelectable!: boolean;
  @ApiProperty({ type: 'integer' }) itemsCount!: number;
  @ApiProperty({
    example: '480000.00',
    description: 'Сумма позиций для справки; цена пакета от неё не зависит',
  })
  estimatedItemsTotal!: string;
}

export class PackageItemResponse {
  @ApiProperty({ enum: enumCodes('packageItemSource') }) source!: string;
  @ApiProperty(NULLABLE_TEXT) serviceId!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty(NULLABLE_TEXT) workScope!: string | null;
  @ApiProperty({ example: '1' }) quantity!: string;
  @ApiProperty({ example: '150000.00' }) unitPrice!: string;
  @ApiProperty(NULLABLE_REF) workUnit!: ReferenceRefResponse | null;
  @ApiProperty(NULLABLE_TEXT) volume!: string | null;
}

export class PackageResponse extends PackageSummaryResponse {
  @ApiProperty({ type: [PackageItemResponse] }) items!: PackageItemResponse[];
}

export class SpecializationResponse {
  @ApiProperty() id!: string;
  @ApiProperty(NULLABLE_TEXT) code!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() isSystem!: boolean;
  @ApiProperty({ type: 'array', items: { type: 'string', format: 'uuid' } })
  directionIds!: string[];
}

export class SpecializationRefResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class EmployeeSpecializationResponse extends SpecializationRefResponse {
  @ApiProperty({ enum: enumCodes('capacityLevel'), nullable: true })
  level!: string | null;
}

export class DirectionRefResponse extends ReferenceRefResponse {
  @ApiProperty() color!: string;
}

export class UserRefResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
}

export class EmployeeConsentResponse {
  @ApiProperty(DATE) givenOn!: string;
  @ApiProperty({ enum: enumCodes('employeeConsentBasis') }) basis!: string;
  @ApiProperty(NULLABLE_TEXT) documentRef!: string | null;
}

/** Скрытое правами поле — null (§6.2). */
export class EmployeeResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ enum: enumCodes('employeeCategory') }) category!: string;
  @ApiProperty() isProjectPerformer!: boolean;
  @ApiProperty() isOrganization!: boolean;
  @ApiProperty(NULLABLE_TEXT) position!: string | null;
  @ApiProperty(NULLABLE_TEXT) email!: string | null;
  @ApiProperty(NULLABLE_TEXT) phone!: string | null;
  @ApiProperty(NULLABLE_TEXT) notes!: string | null;
  @ApiProperty({ type: EmployeeConsentResponse, nullable: true })
  consent!: EmployeeConsentResponse | null;
  @ApiProperty({
    type: UserRefResponse,
    nullable: true,
    description: 'Учётная запись сотрудника',
  })
  account!: UserRefResponse | null;
  @ApiProperty({ type: UserRefResponse, nullable: true })
  managerUser!: UserRefResponse | null;
  @ApiProperty({ type: [EmployeeSpecializationResponse] })
  specializations!: EmployeeSpecializationResponse[];
  @ApiProperty({ type: [DirectionRefResponse] })
  directions!: DirectionRefResponse[];
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: Date, nullable: true }) anonymizedAt!: Date | null;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

const AUTHOR_NAME = {
  type: String,
  nullable: true,
  description: 'Имя автора версии; null — учётной записи уже нет',
} as const;

export class CapacityNormResponse {
  @ApiProperty({ type: SpecializationRefResponse, nullable: true })
  specialization!: SpecializationRefResponse | null;
  @ApiProperty({ type: String, nullable: true }) level!: string | null;
  @ApiProperty() context!: string;
  @ApiProperty({ type: Number, nullable: true }) periodCount!: number | null;
  @ApiProperty({ type: String, nullable: true }) periodUnit!: string | null;
  @ApiProperty({ type: String, nullable: true }) minValue!: string | null;
  @ApiProperty({ type: String, nullable: true }) maxValue!: string | null;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: String, nullable: true }) createdById!: string | null;
  @ApiProperty(AUTHOR_NAME) createdByName!: string | null;
  @ApiProperty() createdAt!: Date;

  @ApiProperty() id!: string;
  @ApiProperty(NULLABLE_REF) projectRole!: ReferenceRefResponse | null;
  @ApiProperty({ type: EmployeeRefResponse, nullable: true })
  employee!: EmployeeRefResponse | null;
  @ApiProperty(NULLABLE_REF) direction!: ReferenceRefResponse | null;
  @ApiProperty({ enum: enumCodes('capacityMetric') }) metric!: string;
  @ApiProperty(NULLABLE_REF) workUnit!: ReferenceRefResponse | null;
  @ApiProperty({ type: String, nullable: true, example: '4' }) value!:
    string | null;
  @ApiProperty(DATE) validFrom!: string;
  @ApiProperty(NULLABLE_DATE) validTo!: string | null;
}

export class RateCardTierResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '0.000' }) fromVolume!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null — без верхней границы',
  })
  toVolume!: string | null;
  @ApiProperty() fromInclusive!: boolean;
  @ApiProperty() toInclusive!: boolean;
  @ApiProperty({ example: '15000.00' }) rate!: string;
}

export class RateCardRoleResponse extends ReferenceRefResponse {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Специализация роли: ставку предлагают сотрудникам с этой специализацией',
  })
  specializationId!: string | null;
}
export class RoleRateCardResponse extends PayRulesResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: ReferenceRefResponse, nullable: true })
  specialization!: ReferenceRefResponse | null;
  @ApiProperty({ type: RateCardRoleResponse, nullable: true })
  projectRole!: RateCardRoleResponse | null;
  @ApiProperty(NULLABLE_REF) direction!: ReferenceRefResponse | null;
  @ApiProperty({ enum: enumCodes('paymentScheme') }) scheme!: string;
  @ApiProperty({ type: String, nullable: true }) baseSalary!: string | null;
  @ApiProperty({ type: String, nullable: true }) plannedProjectsPerPerson!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) ratePerProject!: string | null;
  @ApiProperty(NULLABLE_REF) workUnit!: ReferenceRefResponse | null;
  @ApiProperty({ enum: enumCodes('paymentTierBasis') }) tierBasis!: string;
  @ApiProperty({ type: [RateCardTierResponse] }) tiers!: RateCardTierResponse[];
  @ApiProperty(DATE) validFrom!: string;
  @ApiProperty(NULLABLE_DATE) validTo!: string | null;
  @ApiProperty() reason!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ type: String, nullable: true }) createdById!: string | null;
  @ApiProperty(AUTHOR_NAME) createdByName!: string | null;
  @ApiProperty() createdAt!: Date;
}

export class CatalogPriceResponse {
  @ApiProperty() id!: string;
  @ApiProperty(NULLABLE_TEXT) serviceId!: string | null;
  @ApiProperty(NULLABLE_TEXT) packageId!: string | null;
  @ApiProperty(NULLABLE_TEXT) amount!: string | null;
  @ApiProperty(DATE) validFrom!: string;
  @ApiProperty(NULLABLE_DATE) validTo!: string | null;
  @ApiProperty(NULLABLE_TEXT) createdById!: string | null;
  @ApiProperty(AUTHOR_NAME) createdByName!: string | null;
  @ApiProperty() createdAt!: Date;
}
