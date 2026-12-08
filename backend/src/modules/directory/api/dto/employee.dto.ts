import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsUUID,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { StatusPageQueryDto } from '../../../../platform/http/page';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type { AccountLink } from '../../application/employee-accounts.service';
import type {
  EmployeeConsent,
  EmployeeFields,
  EmployeeFilter,
} from '../../application/employees.service';
import { type EnumCode, enumCodes } from '../../domain/enum-labels';
import { MAX_SPECIALIZATION_LENGTH } from './specialization.dto';

const CATEGORIES = enumCodes('employeeCategory');
const CONSENT_BASES = enumCodes('employeeConsentBasis');

const MAX_FULL_NAME_LENGTH = 200;
const MAX_POSITION_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_PHONE_LENGTH = 50;
const MAX_NOTES_LENGTH = 2000;
const MAX_DOCUMENT_REF_LENGTH = 300;
const MAX_SPECIALIZATIONS = 20;
const MAX_DIRECTIONS = 50;
const MIN_REASON_LENGTH = 5;
const MAX_REASON_LENGTH = 500;

export class EmployeeConsentDto implements EmployeeConsent {
  @ApiProperty({ example: '2026-12-01' })
  @IsBusinessDate()
  givenOn!: string;

  @ApiProperty({ enum: CONSENT_BASES, example: 'EMPLOYMENT_CONTRACT' })
  @IsIn(CONSENT_BASES)
  basis!: EnumCode<'employeeConsentBasis'>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Трудовой договор № 15',
    description: 'Номер документа или ссылка на него',
  })
  @NullableText(MAX_DOCUMENT_REF_LENGTH)
  documentRef?: string | null;
}

export class EmployeeSpecializationInputDto {
  @ApiProperty({ example: 'SMM' })
  @Text(MAX_SPECIALIZATION_LENGTH)
  name!: string;

  @ApiPropertyOptional({ enum: enumCodes('capacityLevel'), nullable: true })
  @IsOptional()
  @IsIn(enumCodes('capacityLevel'))
  level?: EnumCode<'capacityLevel'> | null;
}

export class CreateEmployeeDto implements EmployeeFields {
  @ApiProperty({ example: 'Айгуль Нурланова' })
  @Text(MAX_FULL_NAME_LENGTH)
  @MinLength(2)
  fullName!: string;

  @ApiProperty({
    enum: CATEGORIES,
    example: 'STAFF',
    description: 'FREELANCER — внешний исполнитель',
  })
  @IsIn(CATEGORIES)
  category!: EnumCode<'employeeCategory'>;

  @ApiPropertyOptional({
    default: true,
    description:
      'Активный исполнитель проектов должен иметь хотя бы одно направление и специализацию',
  })
  @Omittable()
  @IsBoolean()
  isProjectPerformer?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Подрядчик-организация, только для FREELANCER',
  })
  @Omittable()
  @IsBoolean()
  isOrganization?: boolean;

  @ApiPropertyOptional({
    type: [EmployeeSpecializationInputDto],
    example: [{ name: 'SMM', level: 'MIDDLE' }, { name: 'Контент' }],
    description:
      'Специализации сотрудника и уровень при наличии. Для совместимости строковое имя также принимается; недостающая специализация создаётся',
  })
  @Omittable()
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((entry: unknown) =>
          Object.assign(
            new EmployeeSpecializationInputDto(),
            typeof entry === 'string' ? { name: entry.trim() } : entry,
          ),
        )
      : value,
  )
  @IsArray()
  @ArrayMaxSize(MAX_SPECIALIZATIONS)
  @ValidateNested({ each: true })
  specializations?: EmployeeSpecializationInputDto[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Направления, в которых работает сотрудник. Доступа не дают; пустой список — подходит всем',
  })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(MAX_DIRECTIONS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  directionIds?: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(MAX_POSITION_LENGTH)
  position?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(MAX_EMAIL_LENGTH)
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(MAX_PHONE_LENGTH)
  phone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(MAX_NOTES_LENGTH)
  notes?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Ответственный менеджер. Если он тимлид, сотрудник входит в его команду',
  })
  @IsOptional()
  @IsUUID()
  managerUserId?: string | null;

  @ApiPropertyOptional({
    type: EmployeeConsentDto,
    nullable: true,
    description:
      'Отметка о согласии на обработку персональных данных. Само согласие — в договоре',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => EmployeeConsentDto)
  consent?: EmployeeConsentDto | null;
}

export class UpdateEmployeeDto extends IntersectionType(
  PartialType(CreateEmployeeDto, { skipNullProperties: false }),
  VersionDto,
) {}

export class EmployeeListQueryDto
  extends StatusPageQueryDto
  implements EmployeeFilter
{
  @ApiPropertyOptional({ enum: CATEGORIES })
  @Omittable()
  @IsIn(CATEGORIES)
  category?: EnumCode<'employeeCategory'>;

  @ApiPropertyOptional({
    description: 'Сотрудники этого направления и те, у кого направлений нет',
  })
  @Omittable()
  @IsUUID()
  directionId?: string;

  @ApiPropertyOptional({
    description: 'Сотрудники этого менеджера, например команда тимлида',
  })
  @Omittable()
  @IsUUID()
  managerUserId?: string;

  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  specializationId?: string;

  @ApiPropertyOptional({ enum: enumCodes('capacityLevel') })
  @Omittable()
  @IsIn(enumCodes('capacityLevel'))
  level?: EnumCode<'capacityLevel'>;
}

export class ChangeEmployeeAccountDto
  extends VersionDto
  implements AccountLink
{
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Учётная запись сотрудника; null — убрать связь',
  })
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  userId!: string | null;
}

export class AnonymizeEmployeeDto {
  @ApiProperty({
    example: 'Заявление от 01.12.2026, № 4',
    description:
      'Основание для журнала. Не указывайте здесь персональные данные: запись останется',
  })
  @Text(MAX_REASON_LENGTH)
  @MinLength(MIN_REASON_LENGTH)
  reason!: string;
}
