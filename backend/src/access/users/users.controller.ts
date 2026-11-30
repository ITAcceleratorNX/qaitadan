import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../policy';
import { CreateUserDto } from './dto/create-user.dto';
import { UserRolesDto } from './dto/user-roles.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @RequirePermission(P.USERS_MANAGE)
  @ApiOperation({
    summary: 'Create user with one or more roles',
    description:
      'Пароль создаёт система: oneTimePassword показывается один раз и действует 72 часа. Роли STANDARD выдаёт администратор, MANAGEMENT — CEO и опер. директор (уровни — в GET /meta/roles). Действует самый строгий уровень из набора.',
  })
  create(@CurrentAccess() access: AccessContext, @Body() dto: CreateUserDto) {
    return this.usersService.create(access, dto);
  }

  @Get()
  @RequirePermission(P.USERS_MANAGE)
  @ApiOperation({ summary: 'List users' })
  findAll() {
    return this.usersService.findAll();
  }

  @Get('assignees')
  @RequirePermission(P.EMPLOYEES_WRITE)
  @ApiOperation({
    summary: 'Active users for responsible/manager assignment',
  })
  listAssignees() {
    return this.usersService.listAssignees();
  }

  @Get(':id')
  @RequirePermission(P.USERS_MANAGE)
  @ApiOperation({ summary: 'Get user by id' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findById(id);
  }

  @Put(':id/roles')
  @RequirePermission(P.USERS_MANAGE)
  @ApiOperation({
    summary: 'Replace all roles of a user (not your own)',
    description:
      'Направления роли заменяются вместе с ней. Новые права действуют сразу. Кто может менять роли, определяет самый строгий уровень из старого и нового набора. Если уровень учётной записи повышается, пароль и сессии сбрасываются, а oneTimePassword показывается один раз; иначе он null.',
  })
  setRoles(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserRolesDto,
  ) {
    return this.usersService.setRoles(access, id, dto.roles);
  }

  @Post(':id/reset-password')
  @RequirePermission(P.USERS_MANAGE)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reset password and end all sessions of a user (not your own)',
    description:
      'Может только тот, кто управляет уровнем этой учётной записи. Уровень SERVER — только команда на сервере.',
  })
  resetPassword(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.resetPassword(access, id);
  }

  @Post(':id/deactivate')
  @RequirePermission(P.USERS_MANAGE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Block a user and end all their sessions' })
  deactivate(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.setActive(access, id, false);
  }

  @Post(':id/activate')
  @RequirePermission(P.USERS_MANAGE)
  @HttpCode(200)
  @ApiOperation({ summary: 'Unblock a user' })
  activate(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.setActive(access, id, true);
  }
}
