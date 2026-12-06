import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P, RequirePermission } from '../policy';
import { AuditLogService } from './audit-log.service';
import { AccessLogQueryDto, AuditHistoryQueryDto } from './dto/audit-log.dto';
import {
  AccessEventPageResponse,
  AuditEventPageResponse,
} from './dto/audit-event.response';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../platform/http/api-data-response.decorator';

const CURSOR_NOTE =
  'Новые события сверху. Чтобы получить более старые, передайте meta.nextAfter в after; null — больше событий нет.';

@ApiTags('audit')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class AuditLogController {
  constructor(private readonly auditLog: AuditLogService) {}

  @Get('access-log')
  @RequirePermission(P.ACCESS_LOG_READ)
  @ApiDataResponse(AccessEventPageResponse)
  @ApiOperation({
    summary: 'Access log: account events without financial values',
    description: `Вход и выход, пароли, роли с направлениями, отключение и связь с карточкой сотрудника; создание, изменение, архив и восстановление ролей с основанием. user — чья учётная запись, role — какая роль, actor — кто это сделал. С userId — только события этой учётной записи. ${CURSOR_NOTE}`,
  })
  findAccessEvents(@Query() { userId, ...cursor }: AccessLogQueryDto) {
    return this.auditLog.findAccessEvents(userId, cursor);
  }

  @Get('audit')
  @RequirePermission(P.AUDIT_READ)
  @ApiDataResponse(AuditEventPageResponse)
  @ApiOperation({
    summary: 'History of one record, including financial values',
    description: `Например, entityType=Employee и id карточки. Условия оплаты — отдельные записи: entityType=PaymentTerm. ${CURSOR_NOTE}`,
  })
  findHistory(
    @Query() { entityType, entityId, ...cursor }: AuditHistoryQueryDto,
  ) {
    return this.auditLog.findHistory({ entityType, entityId }, cursor);
  }
}
