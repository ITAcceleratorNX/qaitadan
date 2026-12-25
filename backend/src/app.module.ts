import { WorkModule } from './modules/work';
import { Module } from '@nestjs/common';
// platform — сквозная инфраструктура без бизнес-логики (§4.2)
import { AppConfigModule } from './platform/config/config.module';
import { LoggingModule } from './platform/logging/logging.module';
import { RequestContextModule } from './platform/context/request-context.module';
import { TimeModule } from './platform/time/time.module';
import { AuditModule } from './platform/audit/audit.module';
import { IdempotencyModule } from './platform/idempotency/idempotency.module';
import { PrismaModule } from './platform/database/prisma.module';
import { HealthModule } from './platform/health/health.module';
import { MonitoringModule } from './platform/monitoring/monitoring.module';
// access — аутентификация, пользователи, политика доступа
import { AccessModule } from './access/access.module';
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
    IdempotencyModule,
    PrismaModule,
    HealthModule,
    MonitoringModule,
    AccessModule,
    SalesModule,
    ProjectsModule,
    DirectoryModule,
    ReportingModule,
    FinanceModule,
    DocumentsModule,
    WorkModule,
  ],
})
export class AppModule {}
