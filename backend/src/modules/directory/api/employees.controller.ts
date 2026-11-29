import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../access/auth/jwt-auth.guard';
import { RolesGuard } from '../../../access/policy/roles.guard';
import { Roles } from '../../../access/policy/roles.decorator';
import {
  CreateEmployeeDto,
  EmployeeListQueryDto,
  UpdateEmployeeDto,
} from './dto/employee.dto';
import { EmployeesService } from '../application/employees.service';
import { StatusListQueryDto } from '../../../platform/http/list-query.dto';

@ApiTags('employees')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @ApiOperation({
    summary: 'List employees (no CRM accounts)',
    description: 'Filter by status, category; search by name/position/email',
  })
  findAll(@Query() query: EmployeeListQueryDto) {
    return this.employeesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get employee by id' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.employeesService.findOne(id);
  }

  @Post()
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({
    summary: 'Create employee (directory only, no user account)',
  })
  create(@Body() dto: CreateEmployeeDto) {
    return this.employeesService.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Update employee' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employeesService.update(id, dto);
  }

  @Post(':id/archive')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Archive employee' })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.employeesService.archive(id);
  }

  @Post(':id/restore')
  @Roles(Role.ADMIN, Role.OPERATIONS_DIRECTOR)
  @ApiOperation({ summary: 'Restore employee from archive' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.employeesService.restore(id);
  }
}

@ApiTags('specializations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('specializations')
export class SpecializationsController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @ApiOperation({ summary: 'List specializations for multi-select' })
  list(@Query() query: StatusListQueryDto) {
    return this.employeesService.listSpecializations(query.q);
  }
}
