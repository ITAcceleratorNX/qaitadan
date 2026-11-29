import { Module } from '@nestjs/common';
import { ClientsController } from './api/clients.controller';

/** Клиенты и продажи (§4.1 плана). Сделки и КП появятся в PR-3. */
@Module({
  controllers: [ClientsController],
})
export class SalesModule {}
