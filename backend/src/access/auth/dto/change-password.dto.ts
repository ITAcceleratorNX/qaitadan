import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ description: 'Текущий или одноразовый пароль' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  currentPassword!: string;

  @ApiProperty({
    description:
      'От 10 символов до 72 байт, устойчивый к подбору (PASSWORD_TOO_WEAK)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  newPassword!: string;
}
