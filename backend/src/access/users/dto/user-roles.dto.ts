import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsEnum } from 'class-validator';
import { Role } from '@prisma/client';

export class UserRolesDto {
  @ApiProperty({
    enum: Role,
    enumName: 'Role',
    isArray: true,
    example: [Role.SALES],
    description: 'Полный набор ролей: права ролей объединяются',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(Role, { each: true })
  roles!: Role[];
}
