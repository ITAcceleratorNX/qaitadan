import { Module } from '@nestjs/common';
import { SessionService } from './session.service';

/** Отдельный модуль: сессии нужны и входу, и управлению пользователями. */
@Module({
  providers: [SessionService],
  exports: [SessionService],
})
export class SessionsModule {}
