import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuditLogModule } from './audit-log/audit-log.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { PoliciesGuard } from './policy/policies.guard';
import { RolesModule } from './roles/roles.module';
import { UsersModule } from './users/users.module';

/** Доступ к системе. Guards глобальные, порядок важен: сначала «кто это», затем «что ему можно». */
@Module({
  imports: [AuthModule, UsersModule, RolesModule, AuditLogModule],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PoliciesGuard },
  ],
})
export class AccessModule {}
