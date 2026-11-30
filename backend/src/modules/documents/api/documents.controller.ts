import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  @Get()
  @RequirePermission(P.CONTRACT_READ)
  @ApiOperation({
    summary: 'List document metadata (stub)',
    description:
      'File upload is out of scope. DB holds metadata + polymorphic entity binding.',
  })
  list() {
    return {
      items: [],
      message:
        'Documents metadata model ready. Upload/storage will be a separate stage.',
    };
  }
}
