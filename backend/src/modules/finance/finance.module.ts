import { AccrualsController } from './api/accruals.controller';
import { FinanceQuery } from './application/finance-query';
import { PrismaFinanceQuery } from './infrastructure/finance-query';
import { ClientLedgerQuery } from './application/client-ledger.query';
import { PrismaClientLedgerQuery } from './infrastructure/client-ledger.query';
import { Module } from '@nestjs/common';
import { AccrualStore } from './application/accrual-store';
import { PieceAccruals } from './application/piece-accruals';
import { PrismaAccrualStore } from './infrastructure/accrual-store';
import { DirectoryModule } from '../directory';
import { FinanceController } from './api/finance.controller';
import { PaymentTermsController } from './api/payment-terms.controller';
import { PaymentTermsService } from './application/payment-terms.service';
import { PaymentTermPins } from './application/payment-term-pins';
import { FinancialParametersService } from './application/financial-parameters.service';

/** Финансы (§4.1 плана): условия оплаты. Чтение финансового фундамента, запись — после финансового ТЗ. */
@Module({
  imports: [DirectoryModule],
  controllers: [FinanceController, PaymentTermsController, AccrualsController],
  exports: [PaymentTermPins, PieceAccruals],
  providers: [
    PaymentTermsService,
    PaymentTermPins,
    FinancialParametersService,
    PieceAccruals,
    { provide: AccrualStore, useClass: PrismaAccrualStore },
    { provide: FinanceQuery, useClass: PrismaFinanceQuery },
    { provide: ClientLedgerQuery, useClass: PrismaClientLedgerQuery },
  ],
})
export class FinanceModule {}
