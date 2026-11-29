import { Module } from '@nestjs/common';
import { FinanceController } from './api/finance.controller';

@Module({
  controllers: [FinanceController],
})
export class FinanceModule {}
