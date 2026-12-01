/**
 * Ключ, по которому сравниваются названия специализаций: регистр и «е» вместо «ё» не важны.
 * Иначе «монтажер» стал бы отдельной специализацией без кода, и правила задач не увидели
 * бы монтажёра. Так же ключ считает запрос в specializations.service.ts.
 */
export function specializationKey(name: string): string {
  return name.toLowerCase().replaceAll('ё', 'е');
}
