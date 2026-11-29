import { Module } from '@nestjs/common';
import { ServicesController } from './api/services.controller';
import { PackagesController } from './api/packages.controller';
import {
  EmployeesController,
  SpecializationsController,
} from './api/employees.controller';
import { ServicesService } from './application/services.service';
import { PackagesService } from './application/packages.service';
import { EmployeesService } from './application/employees.service';

/** Справочники и команда (§4.1 плана): каталог услуг и пакетов, сотрудники, специализации. */
@Module({
  controllers: [
    ServicesController,
    PackagesController,
    EmployeesController,
    SpecializationsController,
  ],
  providers: [ServicesService, PackagesService, EmployeesService],
})
export class DirectoryModule {}
