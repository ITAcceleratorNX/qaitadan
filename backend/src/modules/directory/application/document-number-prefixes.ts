import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';

/** У существующей сделки направление может быть архивным, номер ей всё равно нужен. */
@Injectable()
export class DocumentNumberPrefixes {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async get(directionId: string) {
    const found = await this.txHost.tx.direction.findUnique({
      where: { id: directionId },
      select: { contractNumberPrefix: true },
    });
    if (!found) throw new DomainError('DIRECTION_NOT_AVAILABLE');
    return found.contractNumberPrefix;
  }
}
