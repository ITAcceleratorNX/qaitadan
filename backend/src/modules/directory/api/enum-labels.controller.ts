import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../../../access/policy';
import { ENUM_LABELS } from '../domain/enum-labels';

const RESPONSE = Object.fromEntries(
  Object.entries(ENUM_LABELS).map(([name, labels]) => [
    name,
    Object.entries(labels).map(([code, labelRu]) => ({ code, labelRu })),
  ]),
);

@ApiTags('references')
@ApiBearerAuth()
@Controller('references/enums')
export class EnumLabelsController {
  @Get()
  @RequirePermission(P.REFERENCES_READ)
  @ApiOperation({
    summary: 'Labels of fixed values: { name: [{ code, labelRu }] }',
  })
  findAll() {
    return RESPONSE;
  }
}
