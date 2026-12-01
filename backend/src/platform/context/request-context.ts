import { Injectable } from '@nestjs/common';
import { ClsService, type ClsStore } from 'nestjs-cls';

/** Откуда пришёл запрос: для сессий, ограничения попыток и журнала. */
export interface ClientInfo {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

export interface RequestStore extends ClsStore {
  actorUserId?: string;
  client?: ClientInfo;
}

const UNKNOWN_CLIENT: ClientInfo = { ip: null, userAgent: null };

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

  get client(): ClientInfo {
    const client = this.cls.isActive() ? this.cls.get('client') : undefined;
    return client ?? UNKNOWN_CLIENT;
  }

  /** Вызывается после проверки JWT или пароля. */
  setActor(userId: string): void {
    if (this.cls.isActive()) {
      this.cls.set('actorUserId', userId);
    }
  }
}
