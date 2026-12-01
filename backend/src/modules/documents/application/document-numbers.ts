import { Injectable } from '@nestjs/common';
import { appendixNumber } from '../domain/contract-policy';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import { DocumentNumberPrefixes } from '../../directory';

export abstract class DocumentCounterRepository {
  abstract next(directionId: string, year: number): Promise<number>;
  abstract numberExists(number: string): Promise<boolean>;
}
@Injectable()
export class DocumentNumbers {
  constructor(
    private readonly counters: DocumentCounterRepository,
    private readonly prefixes: DocumentNumberPrefixes,
    private readonly calendar: BusinessCalendar,
  ) {}
  async next(directionId: string): Promise<string> {
    const prefix = await this.prefixes.get(directionId);
    const year = parseInt(this.calendar.today().slice(0, 4), 10);
    // Ручная правка могла занять ещё не выданный авто-номер; пропускаем его под блокировкой счётчика.
    for (;;) {
      const value = await this.counters.next(directionId, year);
      const number = `${prefix}-${year}-${value.toString().padStart(4, '0')}`;
      if (!(await this.counters.numberExists(number))) return number;
    }
  }
  async appendix(parentNumber: string, first: number) {
    let appendixNo = first;
    for (;;) {
      const number = appendixNumber(parentNumber, appendixNo);
      if (!(await this.counters.numberExists(number)))
        return { number, appendixNo };
      appendixNo += 1;
    }
  }
}
