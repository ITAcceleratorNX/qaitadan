import { Clock } from '../../src/platform/time/clock';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Часы, которые переводит тест: сроки и паузы проверяются без ожидания. */
export class MutableClock extends Clock {
  private offsetMs = 0;

  /** Отсчёт от реального времени: срок JWT проверяет библиотека по системным часам. */
  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  advance(by: { hours?: number; minutes?: number; seconds?: number }): void {
    const { hours = 0, minutes = 0, seconds = 0 } = by;
    this.offsetMs += hours * HOUR + minutes * MINUTE + seconds * SECOND;
  }
}

/** Часы на заданной дате, которые тест переводит: например, из рабочего месяца в расчётный. */
export class SettableClock extends Clock {
  constructor(private at: Date) {
    super();
  }

  now(): Date {
    return this.at;
  }

  set(at: string): void {
    this.at = new Date(at);
  }
}
