import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../access/auth/jwt-auth.guard';

/**
 * Stub for clients & projects module.
 * Full CRUD is out of MVP foundation scope.
 */
@ApiTags('clients')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('clients')
export class ClientsController {
  @Get()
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
