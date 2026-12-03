const HEALTH_PATH = /^\/api\/v\d+\/health(\/|\?|$)/;

/** Проверки балансировщика и Docker: их нет в журнале запросов и в метриках API. */
export function isHealthCheck(url: string | undefined): boolean {
  return HEALTH_PATH.test(url ?? '');
}
