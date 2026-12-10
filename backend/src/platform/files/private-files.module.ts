import { Module } from '@nestjs/common';
import { PrivateFiles } from './private-files';
@Module({ providers: [PrivateFiles], exports: [PrivateFiles] })
export class PrivateFilesModule {}
