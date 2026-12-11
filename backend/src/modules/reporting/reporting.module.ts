import { Module } from '@nestjs/common';
import { ReportingController } from './api/reporting.controller';
import { AnalyticsController } from './api/analytics.controller';
import { AnalyticsService } from './application/analytics.service';
import { AnalyticsReader } from './application/analytics.reader';
import { PrismaAnalyticsReader } from './infrastructure/prisma-analytics.reader';

@Module({
  controllers: [ReportingController, AnalyticsController],
  providers: [
    AnalyticsService,
    { provide: AnalyticsReader, useClass: PrismaAnalyticsReader },
  ],
})
export class ReportingModule {}
