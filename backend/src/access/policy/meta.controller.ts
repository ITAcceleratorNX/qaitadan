import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '../../platform/http/access-rule';
import { ROLE_CATALOG } from './role-catalog';

@ApiTags('meta')
@ApiBearerAuth()
@Controller('meta')
export class MetaController {
  @Get('roles')
  @Authenticated()
  @ApiOperation({
    summary:
      'Роли CRM: код, название, назначение и признак доступа к деньгам (privileged)',
    description: 'Права текущего пользователя — в permissions из GET /auth/me.',
  })
  roles() {
    return { items: ROLE_CATALOG };
  }
}
