import { PayrollInputsController } from './api/payroll-inputs.controller';
import { PayrollInputSources } from './application/payroll-input-sources';
import { PayrollInputs } from './application/payroll-inputs';
import { PayrollInputsQuery } from './application/payroll-inputs-query';
import { PayrollReadiness } from './application/payroll-readiness';
import { PrismaPayrollInputSources } from './infrastructure/payroll-input.sources';
import { AccrualRates } from './application/accrual-rates';
import {
  PayrollEntries,
  PayrollEntryStore,
} from './application/production-payroll/payroll-entries';
import { PayrollMonthEngine } from './application/production-payroll/payroll-month-engine';
import { PayrollMonthInputs } from './application/production-payroll/payroll-month-inputs';
import { PayrollMonthSources } from './application/production-payroll/payroll-month-sources';
import { PayrollRunStore } from './application/production-payroll/payroll-run-store';
import { CommissionFactsService } from './application/production-payroll/commission-facts.service';
import { PayrollAdjustmentsService } from './application/production-payroll/payroll-adjustments.service';
import { PayrollChanges } from './application/production-payroll/payroll-changes';
import { SalaryAmountsService } from './application/production-payroll/salary-amounts.service';
import { ProductionPayrollSourcesController } from './api/production-payroll-sources.controller';
import { PayrollMonthStateQuery } from './application/production-payroll/payroll-month-state-query';
import { PayrollRefresher } from './application/production-payroll/payroll-refresher';
import { PayrollRegistry } from './application/production-payroll/payroll-registry';
import { PayrollRegistryQuery } from './application/production-payroll/payroll-registry-query';
import { PayrollRunsQuery } from './application/production-payroll/payroll-runs-query';
import { ProductionPayrollRegistryController } from './api/production-payroll-registry.controller';
import { ProductionPayrollController } from './api/production-payroll.controller';
import { PayrollRunsService } from './application/production-payroll/payroll-runs.service';
import { PrismaPayrollEntryStore } from './infrastructure/production-payroll/payroll-entry.store';
import { PrismaPayrollMonthSources } from './infrastructure/production-payroll/payroll-month.sources';
import { PrismaPayrollRegistry } from './infrastructure/production-payroll/payroll-registry';
import { PrismaPayrollRunStore } from './infrastructure/production-payroll/payroll-run.store';
import { ProductionStatementSettlementController } from './api/production-statement-settlement.controller';
import { ProductionStatementsController } from './api/production-statements.controller';
import { PayrollStatementsService } from './application/payroll-statement/payroll-statements.service';
import { CarryoverStore } from './application/payroll-statement/carryover-store';
import { StatementCarryoversQuery } from './application/payroll-statement/statement-carryovers-query';
import { StatementClosing } from './application/payroll-statement/statement-closing';
import { StatementContents } from './application/payroll-statement/statement-content';
import { StatementDecisions } from './application/payroll-statement/statement-decisions';
import { StatementLinesQuery } from './application/payroll-statement/statement-lines-query';
import { StatementLocks } from './application/payroll-statement/statement-locks';
import { StatementMovesService } from './application/payroll-statement/statement-moves.service';
import { StatementQuery } from './application/payroll-statement/statement-query';
import { StatementRegistry } from './application/payroll-statement/statement-registry';
import { SelfApproval } from './application/payroll-statement/statement-self-approval';
import { StatementSources } from './application/payroll-statement/statement-sources';
import { StatementStore } from './application/payroll-statement/statement-store';
import { StatementWatch } from './application/payroll-statement/statement-watch';
import { PrismaCarryoverStore } from './infrastructure/payroll-statement/carryover.store';
import { PrismaStatementRegistry } from './infrastructure/payroll-statement/statement.registry';
import { PrismaStatementSources } from './infrastructure/payroll-statement/statement.sources';
import { PrismaStatementStore } from './infrastructure/payroll-statement/statement.store';
import { SalaryDirectionsController } from './api/salary-directions.controller';
import { EmployeeHomes } from './application/payroll-statement/employee-homes';
import { SalaryDirectionsService } from './application/payroll-statement/salary-directions.service';
import { PayrollRulesController } from './api/payroll-rules.controller';
import { PayrollRulesQuery } from './application/payroll-rules-query';
import { PayrollRulesService } from './application/payroll-rules.service';
import { ProductionReportController } from './api/production-report.controller';
import { ProductionCostsBreakdown } from './application/production-costs';
import { ProductionEconomics } from './application/production-economics';
import { ProductionEconomicsSources } from './application/production-economics-source';
import { ProductionReport } from './application/production-report';
import { ProductionReportExport } from './application/production-report-export';
import { PrismaProductionEconomicsSources } from './infrastructure/production-economics.sources';
import { AdwaveReportController } from './api/adwave-report.controller';
import { AdwaveAccrualReport } from './application/adwave-accrual-report';
import { AdwaveProjectReport } from './application/adwave-project-report';
import { AdwaveReportExport } from './application/adwave-report-export';
import { AdwaveSchemesController } from './api/adwave-schemes.controller';
import { AdwaveSchemesService } from './application/adwave-schemes.service';
import { AdwaveEmployeeTermsService } from './application/adwave-employee-terms.service';
import { AdwaveRates } from './application/adwave-rates';
import { AdwavePayrollStaleness } from './application/adwave-payroll-staleness';
import { AdwaveEconomics } from './application/adwave-economics';
import { AdwaveEconomicsSources } from './application/adwave-economics-source';
import { PrismaAdwaveEconomicsSources } from './infrastructure/adwave-economics.sources';
import { AdwaveEconomicsBreakdown } from './application/adwave-economics-breakdown';
import { AdwaveDiscrepancies } from './application/adwave-discrepancies';
import { AdwavePayrollChanges } from './application/adwave-payroll-changes';
import { AdwavePayrollRefresher } from './application/adwave-payroll-refresher';
import { AdwavePayrollRefreshQuery } from './application/adwave-payroll-refresh-query';
import { AdwavePayrollService } from './application/adwave-payroll.service';
import { AdwavePayrollQuery } from './application/adwave-payroll-query';
import { AdwavePayrollInputs } from './application/adwave-payroll-snapshot';
import { PrismaAdwavePayrollInputs } from './infrastructure/adwave-payroll-inputs';
import { AdwavePayAdjustmentsService } from './application/adwave-pay-adjustments.service';
import { AdwavePayrollSources } from './infrastructure/adwave-payroll-sources';
import { AdwavePayrollController } from './api/adwave-payroll.controller';
import { AdwaveStatementsController } from './api/adwave-statements.controller';
import { AdwaveStatementExport } from './application/adwave-statement-export';
import { AdwaveStatementQuery } from './application/adwave-statement-query';
import { AdwaveStatementSnapshots } from './application/adwave-statement-snapshots';
import { AdwaveStatementService } from './application/adwave-statement.service';
import {
  AdwaveRatesController,
  AdwaveTermsController,
} from './api/adwave-terms.controller';
import { AccrualsController } from './api/accruals.controller';
import { AccrualReportsController } from './api/accrual-reports.controller';
import {
  AccrualExportService,
  AccrualReports,
} from './application/accrual-reports';
import { PrismaAccrualReports } from './infrastructure/accrual-reports';
import { FinanceQuery } from './application/finance-query';
import { PrismaFinanceQuery } from './infrastructure/finance-query';
import { ClientLedgerQuery } from './application/client-ledger.query';
import { PrismaClientLedgerQuery } from './infrastructure/client-ledger.query';
import { Module } from '@nestjs/common';
import { AccrualPeriodsController } from './api/accrual-periods.controller';
import { EmployeeAccrualsController } from './api/employee-accruals.controller';
import { ProjectEconomicsController } from './api/project-economics.controller';
import { FinanceFacade } from './application/finance-facade';
import {
  ProjectEconomicsService,
  ProjectEconomicsSources,
} from './application/project-economics.service';
import { PrismaProjectEconomicsSources } from './infrastructure/project-economics.sources';
import {
  AccrualAdjustmentsService,
  AdjustmentStore,
} from './application/accrual-adjustments.service';
import { WorkCalendarController } from './api/work-calendar.controller';
import { AccrualBasisService } from './application/accrual-basis.service';
import { AccrualPeriodStore } from './application/accrual-period-store';
import { AccrualPeriodsService } from './application/accrual-periods.service';
import { FinanceMetrics } from './application/finance-metrics';
import {
  WorkCalendarService,
  WorkCalendarStore,
} from './application/work-calendar.service';
import { PrismaAccrualPeriodStore } from './infrastructure/accrual-period-store';
import { PrismaWorkCalendarStore } from './infrastructure/work-calendar.store';
import { AccrualStore } from './application/accrual-store';
import { PieceAccruals } from './application/piece-accruals';
import {
  PrismaAccrualStore,
  PrismaAdjustmentStore,
} from './infrastructure/accrual-store';
import { DirectoryModule } from '../directory';
import { FinanceController } from './api/finance.controller';
import { PaymentTermsController } from './api/payment-terms.controller';
import { PaymentTermHook } from './application/payment-term-hook';
import { PaymentTermsService } from './application/payment-terms.service';
import { PaymentTermPins } from './application/payment-term-pins';
import { FinancialParametersService } from './application/financial-parameters.service';

/** Финансы (§4.1 плана): условия оплаты. Чтение финансового фундамента, запись — после финансового ТЗ. */
@Module({
  imports: [DirectoryModule],
  controllers: [
    AdwaveSchemesController,
    AdwaveTermsController,
    AdwaveRatesController,
    AdwavePayrollController,
    AdwaveStatementsController,
    AdwaveReportController,
    ProductionReportController,
    PayrollRulesController,
    PayrollInputsController,
    ProductionPayrollController,
    ProductionPayrollRegistryController,
    ProductionPayrollSourcesController,
    SalaryDirectionsController,
    ProductionStatementsController,
    ProductionStatementSettlementController,
    FinanceController,
    PaymentTermsController,
    // Раньше AccrualsController: иначе /accruals/comparison попадёт в /accruals/:id
    AccrualReportsController,
    AccrualsController,
    AccrualPeriodsController,
    WorkCalendarController,
    EmployeeAccrualsController,
    ProjectEconomicsController,
  ],
  exports: [
    PayrollReadiness,
    PaymentTermHook,
    PaymentTermPins,
    PieceAccruals,
    FinanceFacade,
    AdwaveRates,
    AdwavePayrollStaleness,
    AdwavePayrollChanges,
    PayrollChanges,
  ],
  providers: [
    PayrollInputs,
    PayrollInputsQuery,
    PayrollReadiness,
    { provide: PayrollInputSources, useClass: PrismaPayrollInputSources },
    PayrollMonthInputs,
    PayrollMonthEngine,
    PayrollEntries,
    PayrollRunsService,
    PayrollRunsQuery,
    PayrollRegistryQuery,
    PayrollMonthStateQuery,
    PayrollChanges,
    PayrollRefresher,
    PayrollAdjustmentsService,
    EmployeeHomes,
    SalaryDirectionsService,
    StatementContents,
    StatementQuery,
    StatementLinesQuery,
    PayrollStatementsService,
    StatementMovesService,
    StatementDecisions,
    StatementClosing,
    StatementCarryoversQuery,
    StatementWatch,
    StatementLocks,
    SelfApproval,
    { provide: StatementSources, useClass: PrismaStatementSources },
    { provide: CarryoverStore, useClass: PrismaCarryoverStore },
    { provide: StatementStore, useClass: PrismaStatementStore },
    { provide: StatementRegistry, useClass: PrismaStatementRegistry },
    CommissionFactsService,
    SalaryAmountsService,
    AccrualRates,
    { provide: PayrollMonthSources, useClass: PrismaPayrollMonthSources },
    { provide: PayrollEntryStore, useClass: PrismaPayrollEntryStore },
    { provide: PayrollRunStore, useClass: PrismaPayrollRunStore },
    { provide: PayrollRegistry, useClass: PrismaPayrollRegistry },
    AdwaveSchemesService,
    AdwaveEmployeeTermsService,
    AdwaveRates,
    AdwavePayrollStaleness,
    AdwavePayrollChanges,
    AdwavePayrollRefresher,
    AdwavePayrollRefreshQuery,
    AdwavePayrollService,
    AdwavePayrollQuery,
    AdwaveStatementSnapshots,
    AdwaveStatementService,
    AdwaveStatementQuery,
    AdwaveStatementExport,
    AdwaveProjectReport,
    AdwaveAccrualReport,
    AdwaveReportExport,
    { provide: AdwavePayrollInputs, useClass: PrismaAdwavePayrollInputs },
    AdwavePayAdjustmentsService,
    AdwavePayrollSources,
    PaymentTermHook,
    PaymentTermsService,
    PaymentTermPins,
    FinancialParametersService,
    PieceAccruals,
    AccrualPeriodsService,
    AccrualBasisService,
    AccrualAdjustmentsService,
    FinanceFacade,
    AdwaveEconomics,
    AdwaveEconomicsBreakdown,
    AdwaveDiscrepancies,
    {
      provide: AdwaveEconomicsSources,
      useClass: PrismaAdwaveEconomicsSources,
    },
    PayrollRulesQuery,
    PayrollRulesService,
    ProductionEconomics,
    ProductionCostsBreakdown,
    ProductionReport,
    ProductionReportExport,
    {
      provide: ProductionEconomicsSources,
      useClass: PrismaProductionEconomicsSources,
    },
    ProjectEconomicsService,
    {
      provide: ProjectEconomicsSources,
      useClass: PrismaProjectEconomicsSources,
    },
    { provide: AdjustmentStore, useClass: PrismaAdjustmentStore },
    WorkCalendarService,
    FinanceMetrics,
    AccrualExportService,
    { provide: AccrualReports, useClass: PrismaAccrualReports },
    { provide: AccrualPeriodStore, useClass: PrismaAccrualPeriodStore },
    { provide: WorkCalendarStore, useClass: PrismaWorkCalendarStore },
    { provide: AccrualStore, useClass: PrismaAccrualStore },
    { provide: FinanceQuery, useClass: PrismaFinanceQuery },
    { provide: ClientLedgerQuery, useClass: PrismaClientLedgerQuery },
  ],
})
export class FinanceModule {}
