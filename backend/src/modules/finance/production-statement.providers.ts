import type { Provider } from '@nestjs/common';
import { CarryoverStore } from './application/payroll-statement/carryover-store';
import { CorrectionStore } from './application/payroll-statement/correction-store';
import { EmployeeHomes } from './application/payroll-statement/employee-homes';
import { PayrollStatementsService } from './application/payroll-statement/payroll-statements.service';
import { SalaryDirectionsService } from './application/payroll-statement/salary-directions.service';
import { StatementAdjustments } from './application/payroll-statement/statement-adjustments';
import { StatementCarryoversQuery } from './application/payroll-statement/statement-carryovers-query';
import { StatementClosing } from './application/payroll-statement/statement-closing';
import { StatementContents } from './application/payroll-statement/statement-content';
import { StatementCorrectionsService } from './application/payroll-statement/statement-corrections.service';
import { StatementDecisions } from './application/payroll-statement/statement-decisions';
import { StatementDiscrepancies } from './application/payroll-statement/statement-discrepancies';
import { StatementDiscrepanciesQuery } from './application/payroll-statement/statement-discrepancies-query';
import { StatementExport } from './application/payroll-statement/statement-export';
import { StatementLinesQuery } from './application/payroll-statement/statement-lines-query';
import { StatementLocks } from './application/payroll-statement/statement-locks';
import { StatementMovesService } from './application/payroll-statement/statement-moves.service';
import {
  StatementParts,
  StatementPartsQuery,
} from './application/payroll-statement/statement-parts';
import { StatementQuery } from './application/payroll-statement/statement-query';
import { StatementRegistry } from './application/payroll-statement/statement-registry';
import { SelfApproval } from './application/payroll-statement/statement-self-approval';
import { StatementSources } from './application/payroll-statement/statement-sources';
import { StatementStore } from './application/payroll-statement/statement-store';
import { StatementWatch } from './application/payroll-statement/statement-watch';
import { PrismaCarryoverStore } from './infrastructure/payroll-statement/carryover.store';
import { PrismaCorrectionStore } from './infrastructure/payroll-statement/correction.store';
import { PrismaStatementParts } from './infrastructure/payroll-statement/statement-parts';
import { PrismaStatementRegistry } from './infrastructure/payroll-statement/statement.registry';
import { PrismaStatementSources } from './infrastructure/payroll-statement/statement.sources';
import { PrismaStatementStore } from './infrastructure/payroll-statement/statement.store';

/** Ведомости Production (ТЗ 3.3): формирование, решения, переносы и поправки. */
export const PRODUCTION_STATEMENT_PROVIDERS: Provider[] = [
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
  StatementDiscrepancies,
  StatementDiscrepanciesQuery,
  StatementCorrectionsService,
  StatementAdjustments,
  StatementExport,
  StatementPartsQuery,
  StatementWatch,
  StatementLocks,
  SelfApproval,
  { provide: StatementSources, useClass: PrismaStatementSources },
  { provide: CorrectionStore, useClass: PrismaCorrectionStore },
  { provide: CarryoverStore, useClass: PrismaCarryoverStore },
  { provide: StatementParts, useClass: PrismaStatementParts },
  { provide: StatementStore, useClass: PrismaStatementStore },
  { provide: StatementRegistry, useClass: PrismaStatementRegistry },
];
