import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import { CreateClientDto } from './client.dto';
import type { DealFields, DealFilter } from '../../application/sales.types';
import type { DealStage, DealStatus } from '../../domain/deal-policy';

export class CreateDealDto implements DealFields {
  @ApiProperty() @Text(200) title!: string;
  @ApiProperty() @IsUUID() clientId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  contactId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  directionId?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Предварительная сумма в KZT',
  })
  @IsOptional()
  @IsMoney()
  amount?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  expectedCloseOn?: string | null;
}
/** У нового клиента ещё нет контактов: их добавляют в карточке клиента. */
export class NewClientDealDto extends OmitType(CreateDealDto, [
  'clientId',
  'contactId',
] as const) {}
export class CreateDealWithClientDto {
  @ApiProperty({ type: CreateClientDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CreateClientDto)
  client!: CreateClientDto;
  @ApiProperty({ type: NewClientDealDto })
  @IsObject()
  @ValidateNested()
  @Type(() => NewClientDealDto)
  deal!: NewClientDealDto;
}
export class UpdateDealDto extends IntersectionType(
  PartialType(CreateDealDto, { skipNullProperties: false }),
  VersionDto,
) {}
export class DealListQueryDto extends PageQueryDto implements DealFilter {
  @ApiPropertyOptional() @Omittable() @Text(200) q?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() responsibleUserId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ description: 'Создана с этой даты (YYYY-MM-DD)' })
  @Omittable()
  @IsBusinessDate()
  createdFrom?: string;
  @ApiPropertyOptional({ description: 'Создана по эту дату включительно' })
  @Omittable()
  @IsBusinessDate()
  createdTo?: string;
  @ApiPropertyOptional({ enum: enumCodes('dealStage') })
  @Omittable()
  @IsIn(enumCodes('dealStage'))
  stage?: DealStage;
  @ApiPropertyOptional({ enum: enumCodes('dealStatus') })
  @Omittable()
  @IsIn(enumCodes('dealStatus'))
  status?: DealStatus;
  @ApiPropertyOptional({ description: 'Только «Новые заявки» без направления' })
  @Omittable()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  newLeads?: boolean;
}
export class StageDealDto extends VersionDto {
  @ApiProperty({ enum: enumCodes('dealStage') })
  @IsIn(enumCodes('dealStage'))
  stage!: DealStage;
  @ApiPropertyOptional() @Omittable() @Text(2000) comment?: string;
}
export class LoseDealDto extends VersionDto {
  @ApiProperty() @IsUUID() reasonId!: string;
  @ApiProperty() @Text(2000) comment!: string;
}
export class ReassignDealDto extends VersionDto {
  @ApiProperty() @IsUUID() responsibleUserId!: string;
}
export class StageHistoryQueryDto {
  @ApiPropertyOptional()
  @Omittable()
  @Matches(/^[1-9]\d{0,17}$/)
  after?: string;
}
