import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import { REFERENCE_SELECT } from './catalog';

/**
 * Базовые ставки ролей для калькулятора. В них есть оклады, поэтому они видны только тому,
 * у кого compensation.read действует на всех: своя ставка РОП этот раздел не открывает.
 * До финансового ТЗ значения меняются только миграцией (§6.2).
 */
@Injectable()
export class RoleRateCardsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async findAll(access: AccessContext, page: PageRequest) {
    const where = scopeWhere(access, P.COMPENSATION_READ, {
      direction: null,
      scopes: {},
    });
    const { roleRateCard } = this.txHost.tx;
    const [items, total] = await Promise.all([
      roleRateCard.findMany({
        where,
        select: {
          id: true,
          projectRole: REFERENCE_SELECT,
          direction: REFERENCE_SELECT,
          baseSalary: true,
          plannedProjectsPerPerson: true,
          ratePerProject: true,
          validFrom: true,
          validTo: true,
        },
        orderBy: [
          { projectRole: { sortOrder: 'asc' } },
          { validFrom: 'desc' },
          { id: 'asc' },
        ],
        ...pageWindow(page),
      }),
      roleRateCard.count({ where }),
    ]);
    return toPage(
      items.map((card) => ({
        ...card,
        baseSalary: card.baseSalary.toFixed(2),
        plannedProjectsPerPerson: card.plannedProjectsPerPerson.toString(),
        ratePerProject: card.ratePerProject.toFixed(2),
        validFrom: utcToBusinessDate(card.validFrom),
        validTo: card.validTo && utcToBusinessDate(card.validTo),
      })),
      total,
      page,
    );
  }
}
