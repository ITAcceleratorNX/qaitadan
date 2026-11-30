/**
 * Русские подписи значений, которые агентство не меняет само. Фронтенд берёт их из API,
 * а не хранит копию; казахские подписи позже добавятся здесь же (§16.2 плана).
 * Полноту списка проверяет references.int-spec.ts.
 */
export const ENUM_LABELS = {
  teamAssignmentMode: {
    OPERATIONS_DIRECTOR: 'Команду назначает операционный директор',
    TEAM_LEADS: 'Проекты распределяют тимлиды',
  },
  exchangeRateSource: {
    MANUAL: 'Введён вручную',
    NBRK: 'Нацбанк РК',
  },
  serviceType: {
    MONTHLY: 'Ежемесячная',
    ONE_TIME: 'Разовая',
  },
  employeeCategory: {
    STAFF: 'Штатный',
    FREELANCER: 'Фрилансер',
  },
} as const satisfies Record<string, Record<string, string>>;
