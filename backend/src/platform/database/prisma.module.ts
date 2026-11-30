import { Global, Module } from '@nestjs/common';
import { DatabaseLocaleCheck } from './database-locale.check';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, DatabaseLocaleCheck],
  exports: [PrismaService],
})
export class PrismaModule {}
