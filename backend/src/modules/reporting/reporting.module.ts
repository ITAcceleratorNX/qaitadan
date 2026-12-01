import { Module } from '@nestjs/common';
import { ReportingController } from './api/reporting.controller';

@Module({
  controllers: [ReportingController],
})
export class ReportingModule {}
