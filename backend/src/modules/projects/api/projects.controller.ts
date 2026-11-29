import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../access/auth/jwt-auth.guard';

@ApiTags('projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('projects')
export class ProjectsController {
  @Get()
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
