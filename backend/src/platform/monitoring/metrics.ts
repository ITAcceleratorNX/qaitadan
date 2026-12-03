import { Injectable } from '@nestjs/common';
import {
  Counter,
  type CounterConfiguration,
  Gauge,
  type GaugeConfiguration,
  Histogram,
  type HistogramConfiguration,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

type Config<T> = Omit<T, 'registers'>;

/**
 * Метрики приложения в формате Prometheus (§13.2 плана). У каждого приложения свой реестр,
 * а не глобальный из prom-client: так метрики тестовых приложений не смешиваются.
 * Модуль описывает свои счётчики сам (SalesMetrics и др.), здесь только реестр.
 */
@Injectable()
export class Metrics {
  readonly registry = new Registry();

  constructor() {
    // Память, CPU, задержка event loop, сборка мусора
    collectDefaultMetrics({ register: this.registry });
  }

  counter<T extends string>(config: Config<CounterConfiguration<T>>) {
    return new Counter({ ...config, registers: [this.registry] });
  }

  gauge<T extends string>(config: Config<GaugeConfiguration<T>>) {
    return new Gauge({ ...config, registers: [this.registry] });
  }

  histogram<T extends string>(config: Config<HistogramConfiguration<T>>) {
    return new Histogram({ ...config, registers: [this.registry] });
  }
}
