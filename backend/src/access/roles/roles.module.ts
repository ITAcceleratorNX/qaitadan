import { Module } from '@nestjs/common';
import { MetaController } from './meta.controller';
import { RoleDirectory } from './role-directory';

/** Роли CRM в базе (ADR-26). Настройка ролей в CRM — PR-R3. */
@Module({
  controllers: [MetaController],
  providers: [RoleDirectory],
  exports: [RoleDirectory],
})
export class RolesModule {}
