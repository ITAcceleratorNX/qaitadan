import { Controller, Get, Query } from '@nestjs/common';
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
import { ContractQueries } from '../application/contract-queries';
import { DocumentResponse } from './dto/contract-response.dto';

@ApiTags('documents')
@ApiBearerAuth()
@ApiErrors()
@Controller('documents')
export class DocumentsController {
  constructor(private readonly queries: ContractQueries) {}
  @Get()
  @RequirePermission(P.CONTRACT_READ)
  @ApiDataResponse(DocumentResponse, 'page')
  @ApiOperation({
    summary: 'Метаданные файлов доступных сделок и договоров',
    description:
      'Загрузка файлов — отдельное ТЗ. Скрытая связь не открывается через другую связь того же файла.',
  })
  list(@CurrentAccess() access: AccessContext, @Query() page: PageQueryDto) {
    return this.queries.documents(access, page);
  }
}
