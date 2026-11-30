import { Module } from '@nestjs/common';
import { ReferenceDataModule } from '../../platform/reference-data';
import {
  ComplexityLevelsController,
  DirectionsController,
} from './api/directions.controller';
import {
  EmployeesController,
  SpecializationsController,
} from './api/employees.controller';
import { EnumLabelsController } from './api/enum-labels.controller';
import { ExchangeRatesController } from './api/exchange-rates.controller';
import { PackagesController } from './api/packages.controller';
import { ServicesController } from './api/services.controller';
import { ComplexityLevelsService } from './application/complexity-levels.service';
import { DirectionsService } from './application/directions.service';
import { EmployeesService } from './application/employees.service';
import { ExchangeRatesService } from './application/exchange-rates.service';
import { PackagesService } from './application/packages.service';
import { ServicesService } from './application/services.service';
import { SIMPLE_REFERENCES } from './simple-references';

/**
 * Справочники и команда (§4.1 плана): направления и простые справочники, курсы валют,
 * каталог услуг и пакетов, сотрудники и специализации.
 */
@Module({
  imports: [ReferenceDataModule.forFeature(SIMPLE_REFERENCES)],
  controllers: [
    DirectionsController,
    ComplexityLevelsController,
    ExchangeRatesController,
    EnumLabelsController,
    ServicesController,
    PackagesController,
    EmployeesController,
    SpecializationsController,
  ],
  providers: [
    DirectionsService,
    ComplexityLevelsService,
    ExchangeRatesService,
    ServicesService,
    PackagesService,
    EmployeesService,
  ],
})
export class DirectoryModule {}
