import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '../../platform/http/access-rule';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../platform/http/api-data-response.decorator';
import { RoleListResponse } from './dto/role-info.response';
import { ROLE_CATALOG } from './role-catalog';

@ApiTags('meta')
@ApiBearerAuth()
@ApiErrors()
@Controller('meta')
export class MetaController {
  @Get('roles')
  @Authenticated()
  @ApiDataResponse(RoleListResponse)
  @ApiOperation({
    summary:
      'Роли CRM: код, название, назначение, уровень (level) и нужны ли направления (needsDirections)',
    description:
      'Уровень — кто выдаёт роль: STANDARD — администратор, MANAGEMENT — CEO и опер. директор, SERVER — только команда на сервере, CLOSED — никто. Права текущего пользователя — в grants из GET /auth/me.',
  })
  roles() {
    return { items: ROLE_CATALOG };
  }
}
