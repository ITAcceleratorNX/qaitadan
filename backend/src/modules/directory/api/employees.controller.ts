import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { EmployeeResponse } from './dto/directory-response.dto';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import { EmployeeAccountsService } from '../application/employee-accounts.service';
import { EmployeePrivacyService } from '../application/employee-privacy.service';
import { EmployeesService } from '../application/employees.service';
import {
  AnonymizeEmployeeDto,
  ChangeEmployeeAccountDto,
  CreateEmployeeDto,
  EmployeeListQueryDto,
  UpdateEmployeeDto,
} from './dto/employee.dto';

@ApiTags('employees')
@ApiBearerAuth()
@ApiErrors()
@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly accounts: EmployeeAccountsService,
    private readonly privacy: EmployeePrivacyService,
  ) {}

  @Get()
  @RequirePermission(P.EMPLOYEES_READ)
  @ApiOperation({
    summary: 'List employees and external performers',
    description:
      'Поиск q — по ФИО и должности, а по email — только среди тех, чьи контакты видны. Скрытые поля (контакты, заметки, согласие, учётная запись) равны null. Условия оплаты — в /employees/{id}/payment-terms.',
  })
  @ApiDataResponse(EmployeeResponse, 'page')
  findAll(
    @CurrentAccess() access: AccessContext,
    @Query() query: EmployeeListQueryDto,
  ) {
    return this.employees.findAll(access, query);
  }

  @Get(':id')
  @RequirePermission(P.EMPLOYEES_READ)
  @ApiOperation({ summary: 'Get employee by id' })
  @ApiDataResponse(EmployeeResponse)
  findOne(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.employees.findOne(access, id);
  }

  @Post()
  @RequirePermission(P.EMPLOYEES_WRITE)
  @ApiOperation({
    summary: 'Create employee',
    description: 'Учётная запись не создаётся.',
  })
  @ApiDataResponse(EmployeeResponse, 'one', 201)
  create(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateEmployeeDto,
  ) {
    return this.employees.create(access, dto);
  }

  @Patch(':id')
  @RequirePermission(P.EMPLOYEES_WRITE)
  @ApiOperation({
    summary: 'Update employee',
    description:
      'Нужна version из последнего ответа. Специализации и направления заменяются целиком. Обезличенную карточку изменить нельзя.',
  })
  @ApiDataResponse(EmployeeResponse)
  update(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employees.update(access, id, dto);
  }

  @Post(':id/archive')
  @RequirePermission(P.EMPLOYEES_WRITE)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Archive employee',
    description:
      'Архивирование блокируется при открытых назначениях. Связанная обычная учётная запись отключается и все её сессии завершаются в той же транзакции. Системные учётные записи отключаются только командой manage-user на сервере.',
  })
  @ApiDataResponse(EmployeeResponse)
  archive(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.employees.setActive(access, id, false);
  }

  @Post(':id/restore')
  @RequirePermission(P.EMPLOYEES_WRITE)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Restore employee from archive',
    description:
      'Восстановление карточки не включает связанную учётную запись и не восстанавливает её доступ.',
  })
  @ApiDataResponse(EmployeeResponse)
  restore(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.employees.setActive(access, id, true);
  }

  @Put(':id/account')
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Link employee to a CRM account or remove the link',
    description:
      'По этой связи пользователь видит свои данные, поэтому меняет её только тот, кто ведёт ставки. Внешнему исполнителю учётную запись дать нельзя. Изменение видно в журнале доступов.',
  })
  @ApiDataResponse(EmployeeResponse)
  changeAccount(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeEmployeeAccountDto,
  ) {
    return this.accounts.change(access, id, dto);
  }

  @Post(':id/anonymize')
  @RequirePermission(P.PERSONAL_DATA_ERASE)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Erase personal data of an archived employee (irreversible)',
    description:
      'Стирает ФИО, контакты, заметки, ссылку на согласие и связь с учётной записью — в карточке и в журнале. Условия оплаты, начисления и история событий остаются.',
  })
  @ApiDataResponse(EmployeeResponse)
  anonymize(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { reason }: AnonymizeEmployeeDto,
  ) {
    return this.privacy.anonymize(access, id, reason);
  }
}
