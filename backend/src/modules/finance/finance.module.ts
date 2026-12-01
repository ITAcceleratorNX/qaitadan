import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory';
import { FinanceController } from './api/finance.controller';
import { PaymentTermsController } from './api/payment-terms.controller';
import { PaymentTermsService } from './application/payment-terms.service';

/** Финансы (§4.1 плана): условия оплаты. Остальные разделы — заглушки до PR-7. */
@Module({
  imports: [DirectoryModule],
  controllers: [FinanceController, PaymentTermsController],
  providers: [PaymentTermsService],
})
export class FinanceModule {}
