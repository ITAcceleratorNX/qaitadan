import { Global, Module } from '@nestjs/common';
import { AuditReader } from './audit-reader';
import { AuditWriter } from './audit-writer';

@Global()
@Module({
  providers: [AuditReader, AuditWriter],
  exports: [AuditReader, AuditWriter],
})
export class AuditModule {}
