import { Global, Module } from '@nestjs/common';
import { ClsModule, type ClsService } from 'nestjs-cls';
import { ClsPluginTransactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { Request } from 'express';
import { PrismaModule } from '../database/prisma.module';
import { PrismaService } from '../database/prisma.service';
import { ensureRequestId } from '../http/request-id';
import { RequestContext, type RequestStore } from './request-context';

/** Длина колонки auth_sessions.user_agent. */
const MAX_USER_AGENT = 255;

/**
 * Контекст запроса в AsyncLocalStorage (CLS): requestId, а позже — автор изменения для аудита.
 * Плагин транзакций даёт use case-ам @Transactional(): все репозитории внутри используют
 * одну транзакцию без передачи параметра tx (ADR-13).
 */
@Global()
@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: Request) => ensureRequestId(req),
        // req.ip учитывает TRUST_PROXY: за reverse proxy это адрес клиента, а не прокси
        setup: (cls: ClsService<RequestStore>, req: Request) => {
          cls.set('client', {
            ip: req.ip ?? null,
            userAgent: req.get('user-agent')?.slice(0, MAX_USER_AGENT) ?? null,
          });
        },
      },
      plugins: [
        new ClsPluginTransactional({
          imports: [PrismaModule],
          adapter: new TransactionalAdapterPrisma({
            prismaInjectionToken: PrismaService,
          }),
        }),
      ],
    }),
  ],
  providers: [RequestContext],
  exports: [RequestContext],
})
export class RequestContextModule {}
