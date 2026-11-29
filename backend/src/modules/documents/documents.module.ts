import { Module } from '@nestjs/common';
import { DocumentsController } from './api/documents.controller';

@Module({
  controllers: [DocumentsController],
})
export class DocumentsModule {}
