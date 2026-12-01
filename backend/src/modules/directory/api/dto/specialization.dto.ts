import { ApiProperty } from '@nestjs/swagger';
import { Text } from '../../../../platform/http/text.decorator';

export const MAX_SPECIALIZATION_LENGTH = 100;

export class RenameSpecializationDto {
  @ApiProperty({ example: 'Копирайтер' })
  @Text(MAX_SPECIALIZATION_LENGTH)
  name!: string;
}
