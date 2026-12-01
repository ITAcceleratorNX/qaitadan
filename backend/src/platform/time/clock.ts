/**
 * Источник текущего времени (§11.6). В домене и use case-ах нет new Date() и Date.now():
 * время приходит через Clock, поэтому тесты задают «сейчас» явно (DIP).
 * Абстрактный класс служит и типом, и DI-токеном.
 */
export abstract class Clock {
  abstract now(): Date;
}

export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}

/** Часы для тестов: всегда возвращают заданный момент. */
export class FixedClock extends Clock {
  constructor(private readonly instant: Date) {
    super();
  }

  now(): Date {
    return new Date(this.instant.getTime());
  }
}
