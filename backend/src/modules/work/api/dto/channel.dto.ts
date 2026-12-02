import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsUrl,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { enumCodes } from '../../../directory';
import { NullableText } from '../../../../platform/http/text.decorator';
import type { ChannelProvider } from '../../domain/event-policy';
import type { ChannelFields } from '../../application/channel.repository';
export class ChannelPathDto {
  @ApiProperty() @IsUUID() id!: string;
  @ApiProperty({ enum: enumCodes('channelProvider') })
  @IsIn(enumCodes('channelProvider'))
  provider!: ChannelProvider;
}
export class PutChannelDto implements ChannelFields {
  @ApiProperty({
    minimum: 0,
    description: '0 при первом сохранении; затем текущая версия',
  })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  version!: number;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(200)
  externalId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(1000)
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  url?: string | null;
}
