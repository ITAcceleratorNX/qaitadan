import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '../../platform/http/access-rule';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../platform/http/api-data-response.decorator';
import { roleLevel } from '../policy/account-level';
import { needsDirections } from '../policy/role-definition';
import { RoleListResponse } from './dto/role-info.response';
import { RoleDirectory } from './role-directory';

@ApiTags('meta')
@ApiBearerAuth()
@ApiErrors()
@Controller('meta')
export class MetaController {
  constructor(private readonly directory: RoleDirectory) {}

  @Get('roles')
  @Authenticated()
  @ApiDataResponse(RoleListResponse)
  @ApiOperation({
    summary:
      'Роли CRM: код, название, назначение, уровень (level) и нужны ли направления (needsDirections)',
    description:
      'Уровень — кто выдаёт роль: STANDARD — администратор, MANAGEMENT — CEO и опер. директор, SERVER — только команда на сервере, CLOSED — роль в архиве, выдать её нельзя. Права текущего пользователя — в grants из GET /auth/me.',
  })
  async roles() {
    const roles = await this.directory.list();
    return {
      // До PR-R4 роли выдают по коду, поэтому в списке только роли с кодом
      items: roles.flatMap((role) =>
        role.code === null
          ? []
          : [
              {
                code: role.code,
                nameRu: role.name,
                purpose: role.description,
                level: role.isActive ? roleLevel(role) : 'CLOSED',
                needsDirections: needsDirections(role),
              },
            ],
      ),
    };
  }
}
