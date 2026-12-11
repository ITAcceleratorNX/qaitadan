import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  WorkCalendarStore,
  type CalendarDay,
  type ConfirmedMonth,
} from '../application/work-calendar.service';

const presentDay = (row: { day: Date; isWorking: boolean; name: string }) => ({
  day: utcToBusinessDate(row.day),
  isWorking: row.isWorking,
  name: row.name,
});
const presentMonth = (row: {
  month: Date;
  workingDays: number;
  confirmedById: string;
  confirmedAt: Date;
}): ConfirmedMonth => ({ ...row, month: utcToBusinessDate(row.month) });

@Injectable()
export class PrismaWorkCalendarStore extends WorkCalendarStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async exceptions(from: string, to: string) {
    const rows = await this.txHost.tx.workCalendarDay.findMany({
      where: {
        day: { gte: businessDateToUtc(from), lte: businessDateToUtc(to) },
      },
      orderBy: { day: 'asc' },
    });
    return rows.map(presentDay);
  }

  async confirmedMonths(from: string, to: string) {
    const rows = await this.txHost.tx.workCalendarMonth.findMany({
      where: {
        month: { gte: businessDateToUtc(from), lte: businessDateToUtc(to) },
      },
      orderBy: { month: 'asc' },
    });
    return rows.map(presentMonth);
  }

  async saveDay(day: CalendarDay, actorUserId: string) {
    const date = businessDateToUtc(day.day);
    return presentDay(
      await this.txHost.tx.workCalendarDay.upsert({
        where: { day: date },
        create: { ...day, day: date, createdById: actorUserId },
        update: { isWorking: day.isWorking, name: day.name },
      }),
    );
  }

  async deleteDay(day: string) {
    await this.txHost.tx.workCalendarDay.delete({
      where: { day: businessDateToUtc(day) },
    });
  }

  async confirmMonth(month: string, workingDays: number, actorUserId: string) {
    return presentMonth(
      await this.txHost.tx.workCalendarMonth.create({
        data: {
          month: businessDateToUtc(month),
          workingDays,
          confirmedById: actorUserId,
        },
      }),
    );
  }

  async unconfirmMonth(month: string) {
    const { count } = await this.txHost.tx.workCalendarMonth.deleteMany({
      where: { month: businessDateToUtc(month) },
    });
    if (count === 0) throw new DomainError('NOT_FOUND');
  }
}
