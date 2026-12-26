// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { EmployeesFacade } from './application/employees.facade';
export { DirectoryModule } from './directory.module';
export {
  type EnumCode,
  enumCodes,
  enumLabel,
  ENUM_LABELS,
} from './domain/enum-labels';

export { ADWAVE_ROLES, isAdwaveRole } from './domain/adwave-roles';
export { CatalogSelection } from './application/catalog-selection';
export { ExchangeRateSnapshots } from './application/exchange-rate-snapshots';
export { DocumentNumberPrefixes } from './application/document-number-prefixes';
export {
  ProjectDirectory,
  type ProjectRules,
} from './application/project-directory';

export { WorkDirectory, type WorkEmployee } from './application/work-directory';
export { WorkloadStaff, type WorkloadNorm } from './application/workload-staff';
export { assertWorkQuantities } from './application/work-quantities';
export {
  EmployeeAccountHook,
  type EmployeeAccountListener,
} from './application/employee-account-hook';

export {
  continuePayRules,
  type PayRules,
  type PayRulesInput,
  resolvePayRules,
  usesPercent,
} from './domain/pay-rules';
export { PaymentRulesDto, PayRulesResponse } from './api/dto/pay-rules.dto';
export { assertTracksDuration } from './application/work-quantities';
