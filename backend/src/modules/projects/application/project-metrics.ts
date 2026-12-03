import { Injectable } from '@nestjs/common';
import { Metrics } from '../../../platform/monitoring/metrics';

/** Бизнес-счётчики проектов (§13.2). Растут после фиксации транзакции. */
@Injectable()
export class ProjectMetrics {
  private readonly created;

  constructor(metrics: Metrics) {
    this.created = metrics.counter({
      name: 'projects_created_total',
      help: 'Созданные проекты',
    });
  }

  projectCreated(): void {
    this.created.inc();
  }
}
