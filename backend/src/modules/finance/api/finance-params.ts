import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { isBusinessDate } from '../../../platform/time/business-date';

/** Месяц в пути: первое число, YYYY-MM-01. */
@Injectable()
export class ParseMonthPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!/^\d{4}-\d{2}-01$/.test(value) || !isBusinessDate(value))
      throw new BadRequestException('month must be YYYY-MM-01');
    return value;
  }
}

/** Бизнес-дата в пути: YYYY-MM-DD. */
@Injectable()
export class ParseBusinessDatePipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isBusinessDate(value))
      throw new BadRequestException('date must be YYYY-MM-DD');
    return value;
  }
}

/** Год календаря в пути. */
@Injectable()
export class ParseYearPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    const year = Number.parseInt(value, 10);
    if (!/^\d{4}$/.test(value) || year < 2000 || year > 2100)
      throw new BadRequestException('year must be 2000–2100');
    return year;
  }
}
