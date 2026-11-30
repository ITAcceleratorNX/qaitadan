import { Injectable } from '@nestjs/common';
import { ClsService, type ClsStore } from 'nestjs-cls';

interface RequestStore extends ClsStore {
  actorUserId?: string;
}

/**
 * Типизированный доступ к контексту текущего запроса из любого слоя без передачи параметров.
 * Вне HTTP-запроса (фоновые задачи, CLI) значения не заданы.
 */
@Injectable()
export class RequestContext {
  constructor(private readonly cls: ClsService<RequestStore>) {}

  get requestId(): string | undefined {
    return this.cls.isActive() ? this.cls.getId() : undefined;
  }

  /** Пользователь, от имени которого выполняется запрос (для журнала изменений). */
  get actorUserId(): string | undefined {
    return this.cls.isActive() ? this.cls.get('actorUserId') : undefined;
  }

  /** Вызывается после проверки JWT. */
  setActor(userId: string): void {
    if (this.cls.isActive()) {
      this.cls.set('actorUserId', userId);
    }
  }
}
