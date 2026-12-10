/** Чего не хватает для запуска: подписи кодов LaunchProblem. */
const PROBLEMS: Record<string, string> = {
  PROJECT_LAUNCH_START_MISSING:
    'Нет даты начала: ни в договоре, ни даты подписания',
  PROJECT_PERIOD_REQUIRED: 'Нет срока: укажите окончание периода',
  PROJECT_LAUNCH_SCOPE_EMPTY: 'В договоре нет позиций',
  PROJECT_LAUNCH_UNIT_MISSING: 'У позиции с объёмом нет единицы',
};
export const problemText = (code: string) => PROBLEMS[code] ?? code;
