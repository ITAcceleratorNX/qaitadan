import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

const MAX_INT = 2_147_483_647;

/** Версия из последнего ответа: если запись с тех пор изменили, сервер ответит 409. */
export class VersionDto {
  @ApiProperty({
    example: 1,
    description:
      'version из последнего ответа. Если запись уже изменили — 409 CONCURRENT_MODIFICATION',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  version!: number;
}
