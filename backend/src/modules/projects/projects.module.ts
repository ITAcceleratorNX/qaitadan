import { Module } from '@nestjs/common';
import { ProjectsController } from './api/projects.controller';

/** Проекты (§4.1 плана). Периоды, объёмы и назначения появятся в PR-5. */
@Module({
  controllers: [ProjectsController],
})
export class ProjectsModule {}
