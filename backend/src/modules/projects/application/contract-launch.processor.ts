import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { RequestContext } from '../../../platform/context/request-context';
import { Clock } from '../../../platform/time/clock';
import { toBusinessDate } from '../../../platform/time/business-date';
import { ContractSignedHook } from '../../documents';
import { LaunchProjectUseCase } from './launch-project.use-case';

/**
 * Обрабатывает только задания, атомарно записанные при подписании (ADR-27): сразу по сигналу
 * подписания и фоном — незавершённые. Полномочия запуска не выдаются пользователю.
 */
@Injectable()
export class ContractLaunchProcessor implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly launching: LaunchProjectUseCase,
    private readonly signed: ContractSignedHook,
    private readonly cls: ClsService,
    private readonly context: RequestContext,
    private readonly clock: Clock,
  ) {}
  onModuleInit() {
    this.signed.register(({ contractId }) => this.process(contractId));
    if (process.env.NODE_ENV !== 'test') {
      this.timer = setInterval(() => {
        void this.drain().catch(() => undefined);
      }, 2000);
      this.timer.unref();
    }
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async drain() {
    if (this.running) return;
    this.running = true;
    try {
      const jobs = await this.txHost.tx.contractLaunch.findMany({
        where: { state: 'PENDING' },
        take: 10,
        orderBy: { createdAt: 'asc' },
        select: { contractId: true },
      });
      for (const job of jobs) await this.process(job.contractId);
    } finally {
      this.running = false;
    }
  }
  async process(contractId: string) {
    try {
      await this.cls.run(async () =>
        this.txHost.withTransaction(async () => {
          await this.txHost.tx
            .$queryRaw`SELECT contract_id FROM contract_launches WHERE contract_id = ${contractId}::uuid FOR UPDATE`;
          const job = await this.txHost.tx.contractLaunch.findUnique({
            where: { contractId },
          });
          if (!job || job.state !== 'PENDING') return;
          this.context.setActor(job.actorId);
          const deal = await this.txHost.tx.deal.findUniqueOrThrow({
            where: { id: job.dealId },
          });
          if (!deal.directionId)
            throw new DomainError('PROJECT_DIRECTION_MISMATCH');
          const access = new AccessContext(
            job.actorId,
            [
              {
                roleId: job.actorId,
                roleName: 'Запуск подписанного договора',
                directionIds: [deal.directionId],
                grants: [
                  { permission: P.PROJECT_CREATE, scope: 'ALL' },
                  { permission: P.CONTRACT_READ, scope: 'ALL' },
                ],
              },
            ],
            null,
            null,
            false,
            toBusinessDate(this.clock.now()),
          );
          // Порядок ручного сценария: сначала блокировка сделки, затем поиск/создание проекта.
          await this.txHost.tx
            .$queryRaw`SELECT id FROM deals WHERE id = ${job.dealId}::uuid FOR UPDATE`;
          const existing = await this.txHost.tx.project.findUnique({
            where: { dealId: job.dealId },
            include: { periods: { take: 1, orderBy: { seqNo: 'asc' } } },
          });
          if (
            existing &&
            (existing.contractId !== contractId ||
              existing.periods[0]?.contractVersionId !== job.contractVersionId)
          )
            throw new DomainError('PROJECT_SIGNED_CONTRACT_REQUIRED');
          const project =
            existing ?? (await this.launching.execute(access, job.dealId, {}));
          await this.txHost.tx.contractLaunch.update({
            where: { contractId },
            data: {
              state: 'SUCCEEDED',
              projectId: project.id,
              attempts: { increment: 1 },
              errorCode: null,
            },
          });
          await this.txHost.tx.projectLaunchEvent.upsert({
            where: { dealId: job.dealId },
            create: { dealId: job.dealId, projectId: project.id, contractId },
            update: {},
          });
        }),
      );
    } catch (error) {
      await this.txHost.tx.contractLaunch.updateMany({
        where: { contractId, state: 'PENDING' },
        data: {
          state: 'FAILED',
          errorCode:
            error instanceof DomainError ? error.code : 'PROJECT_LAUNCH_FAILED',
          attempts: { increment: 1 },
        },
      });
    }
  }
}
