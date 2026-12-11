import type { PrismaClient } from '@prisma/client';

/**
 * Демо производственного календаря 2026 (ADR-29 D3): праздники РК, выпавшие на будни, и
 * подтверждённые прошедшие месяцы — чтобы в демо считались оклады неполного месяца.
 * Переносы выходных постановлением правительства не внесены: перед запуском календарь
 * сверяет финансист. Как и весь seed, только создаёт недостающее.
 */
const YEAR = 2026;
const HOLIDAYS: readonly (readonly [string, string])[] = [
  ['01-01', 'Новый год'],
  ['01-02', 'Новый год'],
  ['01-07', 'Православное Рождество'],
  ['03-09', 'Международный женский день (перенос с 8 марта)'],
  ['03-23', 'Наурыз мейрамы'],
  ['03-24', 'Наурыз мейрамы'],
  ['03-25', 'Наурыз мейрамы'],
  ['05-01', 'Праздник единства народа Казахстана'],
  ['05-07', 'День защитника Отечества'],
  ['05-11', 'День Победы (перенос с 9 мая)'],
  ['05-27', 'Курбан айт'],
  ['07-06', 'День столицы'],
  ['08-31', 'День Конституции (перенос с 30 августа)'],
  ['10-26', 'День Республики (перенос с 25 октября)'],
  ['12-16', 'День Независимости'],
];
/** Подтверждены прошедшие месяцы: декабрь ещё идёт. */
const CONFIRMED_THROUGH_MONTH = 11;

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const isWeekend = (date: Date) => [0, 6].includes(date.getUTCDay());

/** Рабочие дни месяца: пн–пт без выходных-исключений, как считает триггер БД. */
function workingDays(month: number, holidays: ReadonlySet<string>) {
  let count = 0;
  for (
    let day = new Date(Date.UTC(YEAR, month - 1, 1));
    day.getUTCMonth() === month - 1;
    day = new Date(day.getTime() + 24 * 60 * 60 * 1000)
  )
    if (!isWeekend(day) && !holidays.has(day.toISOString().slice(0, 10)))
      count += 1;
  return count;
}

export async function ensureDemoCalendar(
  prisma: PrismaClient,
  actorUserId: string,
) {
  const days = HOLIDAYS.map(([day, name]) => ({
    day: `${String(YEAR)}-${day}`,
    name,
  })).filter(({ day }) => !isWeekend(utc(day)));
  const holidays = new Set(days.map(({ day }) => day));
  for (let month = 1; month <= CONFIRMED_THROUGH_MONTH; month += 1) {
    const first = utc(`${String(YEAR)}-${String(month).padStart(2, '0')}-01`);
    if (await prisma.workCalendarMonth.findUnique({ where: { month: first } }))
      continue;
    // Исключения подтверждённого месяца менять нельзя: сначала дни, потом месяц
    for (const { day, name } of days.filter(
      ({ day }) => Number(day.slice(5, 7)) === month,
    ))
      await prisma.workCalendarDay.upsert({
        where: { day: utc(day) },
        create: {
          day: utc(day),
          isWorking: false,
          name,
          createdById: actorUserId,
        },
        update: {},
      });
    await prisma.workCalendarMonth.create({
      data: {
        month: first,
        workingDays: workingDays(month, holidays),
        confirmedById: actorUserId,
      },
    });
  }
  // Декабрь не подтверждён: праздник уже в календаре, месяц подтвердят после проверки
  for (const { day, name } of days.filter(
    ({ day }) => Number(day.slice(5, 7)) > CONFIRMED_THROUGH_MONTH,
  ))
    await prisma.workCalendarDay.upsert({
      where: { day: utc(day) },
      create: {
        day: utc(day),
        isWorking: false,
        name,
        createdById: actorUserId,
      },
      update: {},
    });
}
