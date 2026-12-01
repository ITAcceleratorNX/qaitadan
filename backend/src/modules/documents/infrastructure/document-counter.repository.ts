import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DocumentCounterRepository } from '../application/document-numbers';

@Injectable()
export class PrismaDocumentCounters extends DocumentCounterRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  async numberExists(number: string) {
    return (await this.txHost.tx.contract.count({ where: { number } })) > 0;
  }
  async next(directionId: string, year: number) {
    const [counter] = await this.txHost.tx.$queryRaw<{ last_value: number }[]>`
      INSERT INTO document_counters (direction_id,kind,year,last_value)
      VALUES (${directionId}::uuid,'CONTRACT',${year}::smallint,1)
      ON CONFLICT (direction_id,kind,year) DO UPDATE
      SET last_value = document_counters.last_value + 1 RETURNING last_value`;
    if (!counter) throw new Error('Document counter did not return a value');
    return counter.last_value;
  }
}
