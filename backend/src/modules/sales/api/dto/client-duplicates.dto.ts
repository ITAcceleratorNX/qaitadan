import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { NullableText } from '../../../../platform/http/text.decorator';
import type { DuplicateProbe } from '../../application/client-duplicates';

/** Данные проверяются в теле, а не в адресе: в них бывают телефон и e-mail. */
export class DuplicateProbeDto implements DuplicateProbe {
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(200)
  name?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(12)
  binIin?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(50)
  phone?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(254)
  email?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  exceptId?: string | null;
}
export class DuplicateClientResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ enum: ['NAME', 'BIN_IIN', 'PHONE', 'EMAIL'], isArray: true })
  reasons!: string[];
}
export class DuplicateCheckResponse {
  @ApiProperty({ type: [DuplicateClientResponse] })
  visible!: DuplicateClientResponse[];
  @ApiProperty({
    description:
      'Есть совпадение с клиентом вне вашего доступа; подробности не раскрываются',
  })
  hidden!: boolean;
}
