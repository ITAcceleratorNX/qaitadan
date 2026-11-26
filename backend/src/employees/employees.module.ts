import { Module } from '@nestjs/common';
import {
  EmployeesController,
  SpecializationsController,
} from './employees.controller';
import { EmployeesService } from './employees.service';

@Module({
  controllers: [EmployeesController, SpecializationsController],
  providers: [EmployeesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
