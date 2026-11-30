import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import {
  CreateEmployeeDto,
  EmployeeListQueryDto,
  UpdateEmployeeDto,
} from './dto/employee.dto';
import { EmployeesService } from '../application/employees.service';
import { StatusListQueryDto } from '../../../platform/http/list-query.dto';

@ApiTags('employees')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @RequirePermission(P.EMPLOYEES_READ)
  @ApiOperation({
    summary: 'List employees (no CRM accounts)',
    description:
      'Поиск по ФИО и должности, а по email — только среди тех, чьи контакты видны. Скрытые поля (ставка, контакты, заметки) равны null.',
  })
  findAll(
    @CurrentAccess() access: AccessContext,
    @Query() query: EmployeeListQueryDto,
  ) {
    return this.employeesService.findAll(access, query);
  }

  @Get(':id')
  @RequirePermission(P.EMPLOYEES_READ)
  @ApiOperation({ summary: 'Get employee by id' })
  findOne(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.employeesService.findOne(access, id);
  }

  @Post()
  @RequirePermission(P.EMPLOYEES_WRITE)
  @ApiOperation({
    summary: 'Create employee (directory only, no user account)',
  })
  create(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateEmployeeDto,
  ) {
    return this.employeesService.create(access, dto);
  }

  @Patch(':id')
  @RequirePermission(P.EMPLOYEES_WRITE)
  @ApiOperation({ summary: 'Update employee' })
  update(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employeesService.update(access, id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.EMPLOYEES_WRITE)
  @ApiOperation({ summary: 'Archive employee' })
  archive(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.employeesService.archive(access, id);
  }

  @Post(':id/restore')
  @RequirePermission(P.EMPLOYEES_WRITE)
  @ApiOperation({ summary: 'Restore employee from archive' })
  restore(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.employeesService.restore(access, id);
  }
}

@ApiTags('specializations')
@ApiBearerAuth()
@Controller('specializations')
export class SpecializationsController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @RequirePermission(P.EMPLOYEES_READ)
  @ApiOperation({ summary: 'List specializations for multi-select' })
  list(@Query() query: StatusListQueryDto) {
    return this.employeesService.listSpecializations(query.q);
  }
}
