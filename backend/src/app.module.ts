import { Module } from '@nestjs/common';
// platform — сквозная инфраструктура без бизнес-логики (§4.2)
import { AppConfigModule } from './platform/config/config.module';
import { LoggingModule } from './platform/logging/logging.module';
import { RequestContextModule } from './platform/context/request-context.module';
import { TimeModule } from './platform/time/time.module';
import { AuditModule } from './platform/audit/audit.module';
import { PrismaModule } from './platform/database/prisma.module';
import { HealthModule } from './platform/health/health.module';
// access — аутентификация, пользователи, политика доступа
import { AuthModule } from './access/auth/auth.module';
import { UsersModule } from './access/users/users.module';
import { MetaModule } from './access/policy/meta.module';
// modules — бизнес-модули, подключаются только через публичный API (index.ts)
import { SalesModule } from './modules/sales';
import { ProjectsModule } from './modules/projects';
import { DirectoryModule } from './modules/directory';
import { ReportingModule } from './modules/reporting';
import { FinanceModule } from './modules/finance';
import { DocumentsModule } from './modules/documents';

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    RequestContextModule,
    TimeModule,
    AuditModule,
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    MetaModule,
    SalesModule,
    ProjectsModule,
    DirectoryModule,
    ReportingModule,
    FinanceModule,
    DocumentsModule,
  ],
})
export class AppModule {}
