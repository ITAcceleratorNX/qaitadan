import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentAccess,
  type AccessContext,
  P,
  RequirePermission,
} from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { PageQueryDto } from '../../../platform/http/page';
import { VersionDto } from '../../../platform/http/version.dto';
import { DocumentTemplates } from '../application/document-templates';
import { ContractArtifacts } from '../application/contract-artifacts';
import {
  CreateTemplateDto,
  TemplateResponse,
  ReviewDto,
  ReviewResponse,
} from './dto/document-workflow.dto';
@ApiTags('document-workflow')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class DocumentWorkflowController {
  constructor(
    private readonly templates: DocumentTemplates,
    private readonly artifacts: ContractArtifacts,
  ) {}
  @Get('document-templates')
  @RequirePermission(P.DOCUMENT_TEMPLATES_READ)
  @ApiDataResponse(TemplateResponse, 'page')
  listTemplates(@Query() page: PageQueryDto) {
    return this.templates.list(page);
  }
  @Post('document-templates')
  @RequirePermission(P.DOCUMENT_TEMPLATES_WRITE)
  @ApiDataResponse(TemplateResponse, 'one', 201)
  createTemplate(
    @CurrentAccess() access: AccessContext,
    @Body() body: CreateTemplateDto,
  ) {
    return this.templates.create(access, body);
  }
  @Post('document-templates/:id/archive')
  @HttpCode(200)
  @RequirePermission(P.DOCUMENT_TEMPLATES_WRITE)
  @ApiDataResponse(TemplateResponse)
  archive(@Param('id', ParseUUIDPipe) id: string, @Body() body: VersionDto) {
    return this.templates.archive(id, body.version);
  }
  @Get('contract-versions/:id/reviews')
  @RequirePermission(P.CONTRACT_READ)
  @ApiDataResponse(ReviewResponse, 'page')
  reviews(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.artifacts.reviews(access, id, page);
  }
  @Post('contract-versions/:id/reviews')
  @RequirePermission(P.CONTRACT_WRITE)
  @ApiDataResponse(ReviewResponse, 'one', 201)
  review(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReviewDto,
  ) {
    return this.artifacts.review(access, id, body.version, body);
  }
}
