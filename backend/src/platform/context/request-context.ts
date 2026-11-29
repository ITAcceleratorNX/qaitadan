import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';

/**
 * Типизированный доступ к контексту текущего запроса из любого слоя без передачи параметров.
 * Вне HTTP-запроса (фоновые задачи, CLI) значения не заданы.
 */
@Injectable()
export class RequestContext {
  constructor(private readonly cls: ClsService) {}

  get requestId(): string | undefined {
    return this.cls.isActive() ? this.cls.getId() : undefined;
  }
}
