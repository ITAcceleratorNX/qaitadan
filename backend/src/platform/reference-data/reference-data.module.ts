import { type DynamicModule, Module } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { AuditWriter } from '../audit/audit-writer';
import type { ReferenceConfig } from './reference-data.config';
import { createReferenceController } from './reference-data.controller';
import { ReferenceDataService } from './reference-data.service';

/**
 * Простые справочники (§4.4 плана): код, название, порядок и архив. Новый справочник — таблица
 * в миграции и одна строка конфигурации; API, права, страницы и журнал общие для всех.
 * У справочника с другими полями или правилами свой модуль (например, направления).
 */
@Module({})
export class ReferenceDataModule {
  static forFeature(configs: readonly ReferenceConfig[]): DynamicModule {
    const features = configs.map((config) => ({
      config,
      token: Symbol(`ReferenceDataService:${config.resource}`),
    }));
    return {
      module: ReferenceDataModule,
      controllers: features.map(({ config, token }) =>
        createReferenceController(config, token),
      ),
      providers: features.map(({ config, token }) => ({
        provide: token,
        inject: [TransactionHost, AuditWriter],
        useFactory: (
          ...dependencies: [TransactionHost, AuditWriter]
        ): ReferenceDataService =>
          new ReferenceDataService(config, ...dependencies),
      })),
    };
  }
}
