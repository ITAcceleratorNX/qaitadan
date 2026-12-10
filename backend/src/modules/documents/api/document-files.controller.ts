import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  Authenticated,
  CurrentAccess,
  type AccessContext,
} from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { DocumentFiles } from '../application/document-files';
import {
  FileDownloadResponse,
  FileListDto,
  PrivateFileResponse,
  UploadFileDto,
} from './dto/file.dto';
@ApiTags('private-files')
@ApiBearerAuth()
@ApiErrors()
@Controller('private-files')
export class DocumentFilesController {
  constructor(private readonly files: DocumentFiles) {}
  @Post()
  @Authenticated()
  @ApiDataResponse(PrivateFileResponse, 'one', 201)
  upload(@CurrentAccess() access: AccessContext, @Body() body: UploadFileDto) {
    return this.files.upload(access, body);
  }
  @Get()
  @Authenticated()
  @ApiDataResponse(PrivateFileResponse, 'page')
  list(@CurrentAccess() access: AccessContext, @Query() query: FileListDto) {
    return this.files.list(access, query.dealId, query);
  }
  @Get(':id/download')
  @Authenticated()
  @ApiDataResponse(FileDownloadResponse)
  download(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.files.download(access, id);
  }
}
