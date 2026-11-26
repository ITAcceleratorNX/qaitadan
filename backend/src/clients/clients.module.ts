import { Module } from '@nestjs/common';
import { ClientsController } from './clients.controller';
import { ProjectsController } from './projects.controller';

@Module({
  controllers: [ClientsController, ProjectsController],
})
export class ClientsModule {}
