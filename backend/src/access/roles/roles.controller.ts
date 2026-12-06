import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../platform/http/api-data-response.decorator';
import { P, RequirePermission } from '../policy';
import { AccessCatalogResponse } from './dto/access-catalog.response';
import {
  CreateRoleDto,
  RoleChangesDto,
  RoleFieldsDto,
  RoleReasonDto,
  UpdateRoleDto,
} from './dto/role.dto';
import {
  RoleDiffResponse,
  RoleResponse,
  RoleSummaryResponse,
} from './dto/role.response';
import { RoleDirectory } from './role-directory';
import { RoleSettings } from './role-settings.service';
import {
  ACCESS_CATALOG_VIEW,
  toDiffView,
  toRoleSummary,
  toRoleView,
} from './role.view';

const SAVE_NOTE =
  'Основание обязательно и попадает в журнал вместе с правами до и после. Изменение действует со следующего запроса держателей роли. Проверки — те же, что в предпросмотре: первая из problems вернётся ошибкой.';

/** Раздел «Роли» (ADR-26, §6 плана ролей): смотрит тот, кто выдаёт роли, настраивают CEO и опер. директор. */
@ApiTags('roles')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class RolesController {
  constructor(
    private readonly directory: RoleDirectory,
    private readonly settings: RoleSettings,
  ) {}

  @Get('access-catalog')
  @RequirePermission(P.ROLES_READ)
  @ApiDataResponse(AccessCatalogResponse)
  @ApiOperation({
    summary: 'Access catalog: what a role can be allowed',
    description:
      'Разделы, ресурсы, уровни от узкого к широкому, допустимые области, чувствительность и требования. Учётные записи, роли, направления и персональные данные здесь не выдаются: они только у системных ролей.',
  })
  catalog() {
    return ACCESS_CATALOG_VIEW;
  }

  @Get('roles')
  @RequirePermission(P.ROLES_READ)
  @ApiDataResponse(RoleSummaryResponse, 'list')
  @ApiOperation({
    summary: 'Roles with level, direction mode, holders and archive flag',
  })
  async list() {
    return (await this.directory.records()).map(toRoleSummary);
  }

  @Post('roles/preview')
  @RequirePermission(P.ROLES_MANAGE)
  @HttpCode(200)
  @ApiDataResponse(RoleDiffResponse)
  @ApiOperation({
    summary: 'Preview a new role: level and problems',
    description: 'Ничего не сохраняет.',
  })
  previewNew(@Body() dto: RoleFieldsDto) {
    return toDiffView(this.settings.previewNew(dto));
  }

  @Get('roles/:id')
  @RequirePermission(P.ROLES_READ)
  @ApiDataResponse(RoleResponse)
  @ApiOperation({ summary: 'Role with grants, directions and permissions' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toRoleView(await this.directory.record(id));
  }

  @Post('roles')
  @RequirePermission(P.ROLES_MANAGE)
  @ApiDataResponse(RoleResponse, 'one', 201)
  @ApiOperation({
    summary: 'Create a role',
    description: SAVE_NOTE,
  })
  async create(@Body() dto: CreateRoleDto) {
    const role = await this.settings.create(dto);
    return toRoleView(await this.directory.record(role.id));
  }

  @Post('roles/:id/preview')
  @RequirePermission(P.ROLES_MANAGE)
  @HttpCode(200)
  @ApiDataResponse(RoleDiffResponse)
  @ApiOperation({
    summary: 'Preview role changes: grants, level, holders, problems',
    description:
      'Те же поля, что в PATCH, без version и основания. Ничего не сохраняет.',
  })
  preview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RoleChangesDto) {
    return this.settings.preview(id, dto).then(toDiffView);
  }

  @Patch('roles/:id')
  @RequirePermission(P.ROLES_MANAGE)
  @ApiDataResponse(RoleResponse)
  @ApiOperation({
    summary: 'Change a role (not a system one)',
    description: `Не указанные поля остаются прежними, grants и directionIds заменяются целиком. Повысить уровень и сменить режим направлений роли, которая уже выдана, нельзя: создайте новую. ${SAVE_NOTE}`,
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    await this.settings.update(id, dto);
    return toRoleView(await this.directory.record(id));
  }

  @Post('roles/:id/archive')
  @RequirePermission(P.ROLES_MANAGE)
  @HttpCode(200)
  @ApiDataResponse(RoleResponse)
  @ApiOperation({
    summary: 'Archive a role: it can no longer be granted',
    description:
      'У кого роль уже есть, у тех она действует, пока её не снимут. Основание — в журнал.',
  })
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RoleReasonDto,
  ) {
    await this.settings.setActive(id, false, dto);
    return toRoleView(await this.directory.record(id));
  }

  @Post('roles/:id/restore')
  @RequirePermission(P.ROLES_MANAGE)
  @HttpCode(200)
  @ApiDataResponse(RoleResponse)
  @ApiOperation({ summary: 'Restore an archived role' })
  async restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RoleReasonDto,
  ) {
    await this.settings.setActive(id, true, dto);
    return toRoleView(await this.directory.record(id));
  }
}
