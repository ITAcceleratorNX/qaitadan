import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { PageQueryDto } from '../../../platform/http/page';
import { ContactsService } from '../application/contacts.service';
import {
  AnonymizeContactDto,
  CreateContactDto,
  UpdateContactDto,
} from './dto/client.dto';
import { ContactResponse } from './dto/sales-response.dto';
import { SalesErrors, SalesResponse } from './sales-response.decorator';

@ApiTags('client-contacts')
@ApiBearerAuth()
@SalesErrors()
@Controller()
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}
  @Get('clients/:clientId/contacts')
  @RequirePermission(P.CLIENT_READ)
  @SalesResponse(ContactResponse, 'page')
  @ApiOperation({ summary: 'Контакты клиента' })
  list(
    @CurrentAccess() access: AccessContext,
    @Param('clientId', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ) {
    return this.contacts.list(access, id, query);
  }
  @Post('clients/:clientId/contacts')
  @RequirePermission(P.CLIENT_WRITE)
  @SalesResponse(ContactResponse, 'one', 201)
  @ApiOperation({ summary: 'Добавить контакт' })
  create(
    @CurrentAccess() access: AccessContext,
    @Param('clientId', ParseUUIDPipe) id: string,
    @Body() dto: CreateContactDto,
  ) {
    return this.contacts.create(access, id, dto);
  }
  @Patch('client-contacts/:id')
  @RequirePermission(P.CLIENT_WRITE)
  @SalesResponse(ContactResponse)
  @ApiOperation({ summary: 'Изменить контакт; isActive — архив' })
  update(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateContactDto,
  ) {
    return this.contacts.update(access, id, dto);
  }
  @Post('client-contacts/:id/anonymize')
  @HttpCode(200)
  @RequirePermission(P.PERSONAL_DATA_ERASE)
  @SalesResponse(ContactResponse)
  @ApiOperation({ summary: 'Обезличить архивный контакт и очистить его аудит' })
  anonymize(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnonymizeContactDto,
  ) {
    return this.contacts.anonymize(access, id, dto.reason);
  }
}
