import { CatalogPrices } from './application/catalog-prices';
import { WorkDirectory } from './application/work-directory';
import { ProjectDirectory } from './application/project-directory';
import { Module } from '@nestjs/common';
import { ReferenceDataModule } from '../../platform/reference-data';
import {
  ComplexityLevelsController,
  DirectionsController,
} from './api/directions.controller';
import {
  CapacityNormsController,
  RoleRateCardsController,
} from './api/capacity.controller';
import { EmployeesController } from './api/employees.controller';
import { EnumLabelsController } from './api/enum-labels.controller';
import { ExchangeRatesController } from './api/exchange-rates.controller';
import { PackagesController } from './api/packages.controller';
import { ServicesController } from './api/services.controller';
import { SpecializationsController } from './api/specializations.controller';
import { CapacityNormsService } from './application/capacity-norms.service';
import { WorkloadStaff } from './application/workload-staff';
import { ComplexityLevelsService } from './application/complexity-levels.service';
import { DirectionsService } from './application/directions.service';
import { EmployeeAccountsService } from './application/employee-accounts.service';
import { EmployeePrivacyService } from './application/employee-privacy.service';
import { EmployeesFacade } from './application/employees.facade';
import { EmployeesService } from './application/employees.service';
import { ExchangeRatesService } from './application/exchange-rates.service';
import { PackagesService } from './application/packages.service';
import { RoleRateCardsService } from './application/role-rate-cards.service';
import { ServicesService } from './application/services.service';
import { SpecializationsService } from './application/specializations.service';
import { ExchangeRateSnapshots } from './application/exchange-rate-snapshots';
import { DocumentNumberPrefixes } from './application/document-number-prefixes';
import { CatalogSelection } from './application/catalog-selection';
import { WorkUnitController } from './api/work-units.controller';
import { WorkUnitsService } from './application/work-units.service';
import { SIMPLE_REFERENCES } from './simple-references';
import { UsersModule } from '../../access/users';

/**
 * Справочники и команда (§4.1 плана): направления и простые справочники, курсы валют,
 * каталог услуг и пакетов, сотрудники и специализации, нормативы и базовые ставки ролей.
 */
import { EmployeeAccountHook } from './application/employee-account-hook';

@Module({
  imports: [ReferenceDataModule.forFeature(SIMPLE_REFERENCES), UsersModule],
  controllers: [
    DirectionsController,
    ComplexityLevelsController,
    ExchangeRatesController,
    EnumLabelsController,
    ServicesController,
    PackagesController,
    EmployeesController,
    SpecializationsController,
    CapacityNormsController,
    RoleRateCardsController,
    WorkUnitController,
  ],
  providers: [
    EmployeeAccountHook,
    CatalogPrices,
    WorkDirectory,
    ProjectDirectory,
    DirectionsService,
    ComplexityLevelsService,
    ExchangeRatesService,
    ServicesService,
    PackagesService,
    EmployeesService,
    EmployeeAccountsService,
    EmployeePrivacyService,
    EmployeesFacade,
    SpecializationsService,
    ExchangeRateSnapshots,
    DocumentNumberPrefixes,
    CatalogSelection,
    CapacityNormsService,
    WorkloadStaff,
    RoleRateCardsService,
    WorkUnitsService,
  ],
  exports: [
    EmployeeAccountHook,
    WorkDirectory,
    WorkloadStaff,
    ProjectDirectory,
    EmployeesFacade,
    CatalogSelection,
    ExchangeRateSnapshots,
    DocumentNumberPrefixes,
  ],
})
export class DirectoryModule {}
