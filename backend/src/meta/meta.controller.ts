import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

const ROLES = [
  {
    code: Role.ADMIN,
    nameRu: 'Администратор',
    purpose:
      'Создаёт пользователей, назначает и изменяет роли; полный административный доступ.',
    currentApi: {
      manageUsers: true,
      manageDirectories: true,
      readDirectories: true,
    },
  },
  {
    code: Role.OPERATIONS_DIRECTOR,
    nameRu: 'Операционный директор',
    purpose: 'Полный доступ к управлению проектами и операционным процессам.',
    currentApi: {
      manageUsers: false,
      manageDirectories: true,
      readDirectories: true,
    },
  },
  {
    code: Role.TEAM_LEAD,
    nameRu: 'Тимлид',
    purpose:
      'Ведение проектов после передачи в работу, команда и ежемесячные подтверждения.',
    currentApi: {
      manageUsers: false,
      manageDirectories: false,
      readDirectories: true,
    },
  },
  {
    code: Role.SALES,
    nameRu: 'Продажник',
    purpose: 'Создание и редактирование проекта до передачи в работу.',
    currentApi: {
      manageUsers: false,
      manageDirectories: false,
      readDirectories: true,
    },
  },
  {
    code: Role.FINANCIER,
    nameRu: 'Финансист',
    purpose: 'Просмотр финансовых данных, оплат и задолженностей.',
    currentApi: {
      manageUsers: false,
      manageDirectories: false,
      readDirectories: true,
    },
  },
  {
    code: Role.ACCOUNTANT,
    nameRu: 'Бухгалтер',
    purpose: 'Счета, фиксация поступлений и подтверждающие документы.',
    currentApi: {
      manageUsers: false,
      manageDirectories: false,
      readDirectories: true,
    },
  },
];

@ApiTags('meta')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('meta')
export class MetaController {
  @Get('roles')
  @ApiOperation({
    summary: 'Six CRM roles (MVP matrix; full business ACL later)',
  })
  roles() {
    return {
      items: ROLES,
      note: 'Исполнители из справочника employees не являются ролями и не имеют аккаунта CRM.',
    };
  }
}
