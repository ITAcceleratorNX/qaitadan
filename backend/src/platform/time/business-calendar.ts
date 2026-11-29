import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { type BusinessDate, toBusinessDate } from './business-date';
import { Clock } from './clock';

/** «Сегодня» по часовому поясу агентства для use case-ов. Домен получает дату параметром. */
@Injectable()
export class BusinessCalendar {
  constructor(
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  today(): BusinessDate {
    return toBusinessDate(this.clock.now(), this.config.env.BUSINESS_TIMEZONE);
  }
}
