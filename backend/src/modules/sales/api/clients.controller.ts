import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';

/**
 * Stub for clients & projects module.
 * Full CRUD is out of MVP foundation scope.
 */
@ApiTags('clients')
@ApiBearerAuth()
@Controller('clients')
export class ClientsController {
  @Get()
  @RequirePermission(P.DEAL_READ)
  @ApiOperation({
    summary: 'List clients (stub)',
    description: 'Placeholder route. Business CRUD arrives in a later stage.',
  })
  list() {
    return {
      items: [],
      message: 'Clients module scaffolded. CRUD will be implemented next.',
    };
  }
}
