import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../access/auth/jwt-auth.guard';

@ApiTags('documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('documents')
export class DocumentsController {
  @Get()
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
