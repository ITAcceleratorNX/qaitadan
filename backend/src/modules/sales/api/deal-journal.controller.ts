import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { PageQueryDto } from '../../../platform/http/page';
import { DealNotesService } from '../application/deal-notes.service';
import { DealChanges } from '../application/deal-changes';
import {
  CreateDealNoteDto,
  DealChangeResponse,
  DealChangesQueryDto,
  DealNoteResponse,
} from './dto/deal-journal.dto';

/** Журнал сделки: потребности, коммуникации и история изменений. */
@ApiTags('deals')
@ApiBearerAuth()
@ApiErrors()
@Controller('deals/:id')
export class DealJournalController {
  constructor(
    private readonly notes: DealNotesService,
    private readonly changes: DealChanges,
  ) {}
  @Get('changes')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(DealChangeResponse, 'cursor')
  @ApiOperation({
    summary: 'История изменений сделки, новые первыми',
    description:
      'Этап, ответственный, направление, сумма, отказ и комментарии. Только чтение.',
  })
  listChanges(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DealChangesQueryDto,
  ) {
    return this.changes.list(access, id, query.after);
  }
  @Get('notes')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(DealNoteResponse, 'page')
  @ApiOperation({ summary: 'Потребности и коммуникации, новые первыми' })
  listNotes(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ) {
    return this.notes.list(access, id, query);
  }
  @Post('notes')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(DealNoteResponse, 'one', 201)
  @ApiOperation({
    summary: 'Записать потребность, коммуникацию или внешние данные',
    description: 'Только открытая сделка; внешние данные — на этапах 1.4–1.7.',
  })
  addNote(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateDealNoteDto,
  ) {
    return this.notes.add(access, id, dto);
  }
}
