import { AccrualsController } from './api/accruals.controller';
import { FinanceQuery } from './application/finance-query';
import { PrismaFinanceQuery } from './infrastructure/finance-query';
import { ClientLedgerQuery } from './application/client-ledger.query';
import { PrismaClientLedgerQuery } from './infrastructure/client-ledger.query';
import {
  AccrualStrategyRegistry,
  ACCRUAL_STRATEGIES,
} from './application/accrual-strategy.registry';
import {
  FixedAccrualStrategy,
  ProjectAccrualStrategy,
  MixedAccrualStrategy,
  UnitAccrualStrategy,
  ManualAccrualStrategy,
} from './domain/accrual-strategy';
import { Module } from '@nestjs/common';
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
  exports: [PaymentTermPins],
  providers: [
    PaymentTermsService,
    PaymentTermPins,
    FinancialParametersService,
    AccrualStrategyRegistry,
    { provide: FinanceQuery, useClass: PrismaFinanceQuery },
    { provide: ClientLedgerQuery, useClass: PrismaClientLedgerQuery },
    {
      provide: ACCRUAL_STRATEGIES,
      useFactory: () => [
        new FixedAccrualStrategy(),
        new ProjectAccrualStrategy(),
        new MixedAccrualStrategy(),
        new UnitAccrualStrategy(),
        new ManualAccrualStrategy(),
      ],
    },
  ],
})
export class FinanceModule {}
