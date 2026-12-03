import { MetricsServer } from '../../src/platform/monitoring/metrics-server';
import type { TestApp } from './app';

/** Ответ GET /metrics с внутреннего порта приложения. */
export async function scrapeMetrics(t: TestApp): Promise<string> {
  const response = await fetch(
    `http://127.0.0.1:${t.app.get(MetricsServer).port}/metrics`,
  );
  if (!response.ok) throw new Error(`GET /metrics: ${response.status}`);
  return response.text();
}

/**
 * Значение ряда, например deals_lost_total{reason="NO_BUDGET"}. Ряда ещё нет — 0: счётчик
 * с метками появляется после первого увеличения.
 */
export function metricValue(text: string, series: string): number {
  const line = text.split('\n').find((row) => row.startsWith(`${series} `));
  return line === undefined ? 0 : Number(line.slice(series.length + 1));
}

/** Насколько изменились ряды между двумя ответами /metrics. */
export function metricDelta(before: string, after: string, series: string) {
  return metricValue(after, series) - metricValue(before, series);
}
