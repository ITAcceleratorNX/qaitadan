import { Module } from '@nestjs/common';
import { RoleDirectory } from './role-directory';
import { RoleSettings } from './role-settings.service';
import { RolesController } from './roles.controller';

/** Роли CRM в базе и их настройка (ADR-26). */
@Module({
  controllers: [RolesController],
  providers: [RoleDirectory, RoleSettings],
  exports: [RoleDirectory],
})
export class RolesModule {}
