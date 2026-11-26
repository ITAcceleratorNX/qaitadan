import { Module } from '@nestjs/common';
import { ServicesController } from './services.controller';
import { PackagesController } from './packages.controller';
import { ServicesService } from './services.service';
import { PackagesService } from './packages.service';

@Module({
  controllers: [ServicesController, PackagesController],
  providers: [ServicesService, PackagesService],
  exports: [ServicesService, PackagesService],
})
export class CatalogModule {}
