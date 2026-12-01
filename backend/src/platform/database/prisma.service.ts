import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown
{
  async onModuleInit() {
    await this.$connect();
  }

  /**
   * Не onModuleDestroy: Nest вызывает его до закрытия HTTP-сервера, и начатые запросы
   * остались бы без базы.
   */
  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
