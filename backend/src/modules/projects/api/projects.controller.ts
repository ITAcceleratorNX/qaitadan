import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';

@ApiTags('projects')
@ApiBearerAuth()
@Controller('projects')
export class ProjectsController {
  @Get()
  @RequirePermission(P.PROJECT_READ)
  @ApiOperation({
    summary: 'List projects (stub)',
    description: 'Placeholder route. Project lifecycle comes in a later stage.',
  })
  list() {
    return {
      items: [],
      message: 'Projects module scaffolded. CRUD will be implemented next.',
    };
  }
}
